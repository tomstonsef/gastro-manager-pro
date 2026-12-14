import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function POST() {
  const session = await getSession();
  if (session) await prisma.session.deleteMany({ where: { tokenHash: session.tokenHash } });
  const response = NextResponse.json({ success: true });
  response.cookies.set("gmp_session", "", {
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "lax", path: "/", maxAge: 0
  });
  return response;
}