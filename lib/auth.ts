import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { errors as joseErrors, jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import type { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { resolveAuthSecret } from "@/lib/auth-secret";
import { ACTIVITY_TOUCH_MS, IDLE_TIMEOUT_MS, SESSION_TTL_MS } from "@/lib/lockout";
import { assignedLocationIds, uniqueIds } from "@/lib/membership-locations";
import { canManageCompany } from "@/lib/permissions";
import { highestRole } from "@/lib/roles";

const COOKIE = "gmp_session";

function authKey() {
  return new TextEncoder().encode(resolveAuthSecret());
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const tokenHash = hashToken(token);
  const jwt = await new SignJWT({ sub: userId, sid: tokenHash })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(authKey());
  return { tokenHash, jwt, expiresAt };
}

export function sessionCookie(jwt: string, expiresAt: Date) {
  return {
    name: COOKIE,
    value: jwt,
    options: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax" as const,
      path: "/",
      expires: expiresAt,
    },
  };
}

export function clearedSessionCookie() {
  return {
    name: COOKIE,
    value: "",
    options: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax" as const,
      path: "/",
      maxAge: 0,
    },
  };
}

export async function getSession() {
  const store = await cookies();
  const jwt = store.get(COOKIE)?.value;
  if (!jwt) return null;
  try {
    const { payload } = await jwtVerify(jwt, authKey(), { algorithms: ["HS256"] });
    if (!payload.sub || typeof payload.sid !== "string") return null;
    const session = await prisma.session.findUnique({
      where: { tokenHash: payload.sid },
      select: { userId: true, expiresAt: true, lastActivityAt: true },
    });
    const now = new Date();
    if (!session || session.userId !== payload.sub) return null;
    if (session.expiresAt <= now || now.getTime() - session.lastActivityAt.getTime() >= IDLE_TIMEOUT_MS) {
      await prisma.session.deleteMany({ where: { tokenHash: payload.sid } });
      return null;
    }
    if (now.getTime() - session.lastActivityAt.getTime() >= ACTIVITY_TOUCH_MS) {
      await prisma.session.update({
        where: { tokenHash: payload.sid },
        data: { lastActivityAt: now },
      });
    }
    return { userId: payload.sub, tokenHash: payload.sid };
  } catch (error) {
    if (error instanceof joseErrors.JOSEError) return null;
    throw error;
  }
}

export type CurrentUser = {
  id: string;
  fullName: string;
  preferredLocale: string;
  role: UserRole;
  companyId: string;
  companyName: string;
  locationName: string | null;
  locationLogoKey: string | null;
  locationAccent: string | null;
  locationIds: string[];
  managesAllLocations: boolean;
};

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await getSession();
  if (!session) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      fullName: true,
      preferredLocale: true,
      memberships: {
        where: { status: "ACTIVE" },
        select: {
          role: true,
          companyId: true,
          locationId: true,
          company: { select: { name: true } },
          location: { select: { name: true, logoKey: true, accentColor: true } },
          locations: { select: { locationId: true, location: { select: { name: true, logoKey: true, accentColor: true } } } },
        },
      },
    },
  });
  if (!user || user.memberships.length === 0) return null;
  const role = highestRole(user.memberships.map((membership) => membership.role));
  const primary = user.memberships.find((membership) => membership.role === role) ?? user.memberships[0];
  if (!primary) return null;
  const sameCompany = user.memberships.filter((membership) => membership.companyId === primary.companyId);
  const managesAllLocations = canManageCompany(role);
  const locationIds = uniqueIds(sameCompany.flatMap((membership) => assignedLocationIds(membership)));
  const branded = primary.locations.find((row) => row.locationId === (primary.locationId ?? locationIds[0]))?.location ?? primary.location;
  return {
    id: user.id,
    fullName: user.fullName,
    preferredLocale: user.preferredLocale,
    role,
    companyId: primary.companyId,
    companyName: primary.company.name,
    locationName: branded?.name ?? primary.location?.name ?? null,
    locationLogoKey: branded?.logoKey ?? primary.location?.logoKey ?? null,
    locationAccent: branded?.accentColor ?? primary.location?.accentColor ?? null,
    locationIds,
    managesAllLocations,
  };
}
