import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createSession, sessionCookie } from "@/lib/auth";
import { resolveAuthSecret } from "@/lib/auth-secret";
import { countRecentFailures, recordAttempt } from "@/lib/attempts";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError, safeErrorLog } from "@/lib/errors";
import { clientIp, hashIp } from "@/lib/ip";
import { LOGIN_FAILED_MESSAGE, loginIdentifierIsEmail, normalizeLoginIdentifier } from "@/lib/login-id";
import {
  decideLockout,
  PIN_IP_MAX_FAILURES,
  PIN_IP_WINDOW_MS,
  PIN_LOCKOUT_MS,
  shouldLockAfterFailure,
} from "@/lib/lockout";
import { isSameOrigin } from "@/lib/origin";
import { pinSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let cachedDummyHash: string | null = null;

async function dummyPinHash() {
  if (!cachedDummyHash) cachedDummyHash = await bcrypt.hash("dummy-pin-not-a-user", 12);
  return cachedDummyHash;
}

const userSelect = {
  id: true,
  fullName: true,
  preferredLocale: true,
  pinHash: true,
  failedPinAttempts: true,
  pinLockedUntil: true,
  memberships: { where: { status: "ACTIVE" as const }, select: { id: true } },
};

type LoginUser = {
  id: string;
  fullName: string;
  preferredLocale: string;
  pinHash: string;
  failedPinAttempts: number;
  pinLockedUntil: Date | null;
  memberships: { id: string }[];
};

async function findLoginUsers(companyId: string, identifier: string): Promise<LoginUser[]> {
  const membership = { some: { companyId, status: "ACTIVE" as const } };
  if (loginIdentifierIsEmail(identifier)) {
    return prisma.user.findMany({
      where: { email: { equals: identifier, mode: "insensitive" }, memberships: membership },
      select: userSelect,
    });
  }
  return prisma.user.findMany({
    where: { fullName: { equals: identifier, mode: "insensitive" }, memberships: membership },
    select: userSelect,
  });
}

async function registerFailure(user: LoginUser, ipHash: string) {
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { failedPinAttempts: { increment: 1 } },
    select: { failedPinAttempts: true },
  });
  if (shouldLockAfterFailure(updated.failedPinAttempts)) {
    await prisma.user.update({
      where: { id: user.id },
      data: { pinLockedUntil: new Date(Date.now() + PIN_LOCKOUT_MS) },
    });
  }
  await recordAttempt({ ipHash, kind: "PIN_LOGIN", success: false, userId: user.id });
}

export async function POST(request: Request) {
  try {
    if (!isSameOrigin(request)) {
      return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403 });
    }

    const secret = resolveAuthSecret();
    const ipHash = hashIp(clientIp(request), secret);
    const recentFailures = await countRecentFailures(ipHash, "PIN_LOGIN", PIN_IP_WINDOW_MS);
    if (recentFailures >= PIN_IP_MAX_FAILURES) {
      return NextResponse.json(
        { error: "Previše neuspjelih pokušaja s ove adrese. Pokušajte ponovno kasnije." },
        { status: 429, headers: { "Retry-After": "900" } },
      );
    }

    const parsed = pinSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      await recordAttempt({ ipHash, kind: "PIN_LOGIN", success: false });
      return NextResponse.json({ error: LOGIN_FAILED_MESSAGE }, { status: 400 });
    }

    const identifier = normalizeLoginIdentifier(parsed.data.identifier);
    const candidates = identifier ? await findLoginUsers(parsed.data.companyId, identifier) : [];
    const dummyHash = await dummyPinHash();

    if (candidates.length === 0) {
      await bcrypt.compare(parsed.data.pin, dummyHash);
      await recordAttempt({ ipHash, kind: "PIN_LOGIN", success: false });
      return NextResponse.json({ error: LOGIN_FAILED_MESSAGE }, { status: 401 });
    }

    const unlocked: LoginUser[] = [];
    for (const user of candidates) {
      const decision = decideLockout({
        failedAttempts: user.failedPinAttempts,
        lockedUntil: user.pinLockedUntil,
        now: new Date(),
      });
      if (decision.action === "reject") {
        if (!user.pinLockedUntil || user.pinLockedUntil.getTime() <= Date.now()) {
          await prisma.user.update({
            where: { id: user.id },
            data: { pinLockedUntil: decision.retryAt },
          });
        }
        await recordAttempt({ ipHash, kind: "PIN_LOGIN", success: false, userId: user.id });
        continue;
      }
      if (decision.resetCounter) {
        await prisma.user.update({
          where: { id: user.id },
          data: { failedPinAttempts: 0, pinLockedUntil: null },
        });
        user.failedPinAttempts = 0;
        user.pinLockedUntil = null;
      }
      unlocked.push(user);
    }

    if (unlocked.length === 0) {
      await bcrypt.compare(parsed.data.pin, dummyHash);
      return NextResponse.json({ error: LOGIN_FAILED_MESSAGE }, { status: 401 });
    }

    const matches: LoginUser[] = [];
    for (const user of unlocked) {
      const pinMatches = await bcrypt.compare(parsed.data.pin, user.pinHash);
      if (pinMatches && user.memberships.length > 0) matches.push(user);
    }

    if (matches.length !== 1) {
      for (const user of unlocked) await registerFailure(user, ipHash);
      return NextResponse.json({ error: LOGIN_FAILED_MESSAGE }, { status: 401 });
    }

    const user = matches[0]!;
    const session = await createSession(user.id);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { failedPinAttempts: 0, pinLockedUntil: null },
      }),
      prisma.session.create({
        data: { userId: user.id, tokenHash: session.tokenHash, expiresAt: session.expiresAt },
      }),
      prisma.loginAttempt.create({
        data: { userId: user.id, ipHash, kind: "PIN_LOGIN", success: true },
      }),
    ]);

    const response = NextResponse.json({
      user: { fullName: user.fullName, preferredLocale: user.preferredLocale },
    });
    const cookie = sessionCookie(session.jwt, session.expiresAt);
    response.cookies.set(cookie.name, cookie.value, cookie.options);
    return response;
  } catch (error) {
    console.error("PIN login failed", safeErrorLog(error));
    if (isAuthSecretError(error)) {
      return NextResponse.json(
        { error: "Prijava nije dostupna. Provjerite AUTH_SECRET na poslužitelju." },
        { status: 500 },
      );
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("api/auth/pin", error);
      return NextResponse.json({ error: "Baza podataka trenutno nije dostupna." }, { status: 503 });
    }
    return NextResponse.json({ error: "Prijava trenutno nije dostupna." }, { status: 500 });
  }
}
