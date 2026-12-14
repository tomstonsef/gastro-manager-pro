import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSession, hashToken } from "@/lib/auth";

const schema = z.object({
  userId: z.string().min(1).max(64),
  pin: z.string().regex(/^\d{4,8}$/)
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Neispravni podaci za prijavu." }, { status: 400 });

  const user = await prisma.user.findUnique({
    where: { id: parsed.data.userId },
    include: { memberships: { where: { status: "ACTIVE" }, select: { id: true } } }
  });
  if (!user || user.memberships.length === 0 || !(await bcrypt.compare(parsed.data.pin, user.pinHash))) {
    return NextResponse.json({ error: "Prijava nije uspjela. Provjerite korisnika i PIN." }, { status: 401 });
  }

  const session = await createSession(user.id);
  await prisma.session.create({
    data: { userId: user.id, tokenHash: hashToken(session.token), expiresAt: session.expiresAt }
  });
  const response = NextResponse.json({
    user: { id: user.id, fullName: user.fullName, preferredLocale: user.preferredLocale }
  });
  response.cookies.set("gmp_session", session.jwt, {
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "lax", path: "/", expires: session.expiresAt
  });
  return response;
}