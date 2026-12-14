import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

const secret = process.env.AUTH_SECRET;
if (!secret || secret.length < 32) {
  if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET must contain at least 32 characters.");
}
const key = new TextEncoder().encode(secret || "development-only-secret-change-this-32");

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7);
  const jwt = await new SignJWT({ sub: userId, sid: hashToken(token) })
    .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("7d").sign(key);
  return { token, jwt, expiresAt };
}

export async function getSession() {
  const store = await cookies();
  const jwt = store.get("gmp_session")?.value;
  if (!jwt) return null;
  try {
    const { payload } = await jwtVerify(jwt, key);
    if (!payload.sub || typeof payload.sid !== "string") return null;
    const session = await prisma.session.findUnique({ where: { tokenHash: payload.sid }, select: { userId: true, expiresAt: true } });
    if (!session || session.userId !== payload.sub || session.expiresAt <= new Date()) return null;
    return { userId: payload.sub, tokenHash: payload.sid };
  } catch {
    return null;
  }
}