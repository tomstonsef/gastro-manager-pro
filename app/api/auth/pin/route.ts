import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createSession, sessionCookie } from "@/lib/auth";
import { resolveAuthSecret } from "@/lib/auth-secret";
import { countRecentFailures, recordAttempt } from "@/lib/attempts";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError, safeErrorLog } from "@/lib/errors";
import { clientIp, hashIp } from "@/lib/ip";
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
      return NextResponse.json({ error: "Neispravni podaci za prijavu." }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: parsed.data.userId },
      select: {
        id: true,
        fullName: true,
        preferredLocale: true,
        pinHash: true,
        failedPinAttempts: true,
        pinLockedUntil: true,
        memberships: { where: { status: "ACTIVE" }, select: { id: true } },
      },
    });

    if (user) {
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
        const retryAfter = Math.max(1, Math.ceil((decision.retryAt.getTime() - Date.now()) / 1000));
        return NextResponse.json(
          { error: "Previše neuspjelih pokušaja. Prijava je privremeno zaključana." },
          { status: 429, headers: { "Retry-After": String(retryAfter) } },
        );
      }
      if (decision.resetCounter) {
        await prisma.user.update({
          where: { id: user.id },
          data: { failedPinAttempts: 0, pinLockedUntil: null },
        });
      }
    }

    const pinMatches = await bcrypt.compare(parsed.data.pin, user?.pinHash ?? (await dummyPinHash()));
    if (!user || user.memberships.length === 0 || !pinMatches) {
      if (user) {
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
      } else {
        await recordAttempt({ ipHash, kind: "PIN_LOGIN", success: false });
      }
      return NextResponse.json(
        { error: "Prijava nije uspjela. Provjerite korisnika i PIN." },
        { status: 401 },
      );
    }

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
      user: { id: user.id, fullName: user.fullName, preferredLocale: user.preferredLocale },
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
