import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { countRecentFailures, recordAttempt } from "@/lib/attempts";
import { resolveAuthSecret } from "@/lib/auth-secret";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError, safeErrorLog } from "@/lib/errors";
import { clientIp, hashIp } from "@/lib/ip";
import { SETUP_IP_MAX_ATTEMPTS, SETUP_IP_WINDOW_MS } from "@/lib/lockout";
import { isSameOrigin } from "@/lib/origin";
import { setupTokenMatches, setupTokenStatus } from "@/lib/setup-token";
import { slugify } from "@/lib/slug";
import { setupSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let ipHash: string | null = null;
  try {
    if (!isSameOrigin(request)) {
      return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403 });
    }
    if (setupTokenStatus() === "invalid") {
      return NextResponse.json(
        { error: "Početno postavljanje nije ispravno konfigurirano (SETUP_TOKEN)." },
        { status: 500 },
      );
    }

    const secret = resolveAuthSecret();
    ipHash = hashIp(clientIp(request), secret);
    const recentFailures = await countRecentFailures(ipHash, "SETUP", SETUP_IP_WINDOW_MS);
    if (recentFailures >= SETUP_IP_MAX_ATTEMPTS) {
      return NextResponse.json(
        { error: "Previše pokušaja postavljanja. Pokušajte ponovno kasnije." },
        { status: 429, headers: { "Retry-After": "3600" } },
      );
    }

    const parsed = setupSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      await recordAttempt({ ipHash, kind: "SETUP", success: false });
      return NextResponse.json({ error: "Provjerite unesene podatke." }, { status: 400 });
    }
    if (!setupTokenMatches(parsed.data.setupToken)) {
      await recordAttempt({ ipHash, kind: "SETUP", success: false });
      return NextResponse.json({ error: "Sigurnosni token nije ispravan." }, { status: 403 });
    }

    const data = parsed.data;
    const result = await prisma.$transaction(
      async (tx) => {
        if ((await tx.user.count()) > 0) throw new Error("SETUP_CLOSED");
        const company = await tx.company.create({
          data: { name: data.companyName, slug: slugify(data.companyName) },
        });
        const location = await tx.location.create({
          data: { companyId: company.id, name: data.locationName },
        });
        const user = await tx.user.create({
          data: {
            fullName: data.ownerName,
            email: data.email || null,
            pinHash: await bcrypt.hash(data.pin, 12),
            preferredLocale: "hr",
            memberships: {
              create: {
                companyId: company.id,
                locationId: location.id,
                role: "OWNER",
                status: "ACTIVE",
                locations: { create: { locationId: location.id } },
              },
            },
          },
        });
        return { companyId: company.id, locationId: location.id, userId: user.id };
      },
      { isolationLevel: "Serializable" },
    );

    await recordAttempt({ ipHash, kind: "SETUP", success: true, userId: result.userId }).catch((auditError) => {
      console.error("Setup audit failed", safeErrorLog(auditError));
    });
    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "SETUP_CLOSED") {
      if (ipHash) await recordAttempt({ ipHash, kind: "SETUP", success: false }).catch(() => undefined);
      return NextResponse.json({ error: "Početno postavljanje je već završeno." }, { status: 409 });
    }
    console.error("Setup failed", safeErrorLog(error));
    if (isAuthSecretError(error)) {
      return NextResponse.json(
        { error: "Postavljanje nije dostupno. Provjerite AUTH_SECRET na poslužitelju." },
        { status: 500 },
      );
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("api/setup", error);
      return NextResponse.json({ error: "Baza podataka trenutno nije dostupna." }, { status: 503 });
    }
    return NextResponse.json(
      { error: "Postavljanje nije uspjelo. Provjerite bazu i pokušajte ponovno." },
      { status: 500 },
    );
  }
}
