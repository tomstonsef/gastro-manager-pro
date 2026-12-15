import { NextResponse } from "next/server";
import { clearedSessionCookie, getSession } from "@/lib/auth";
import { safeErrorLog } from "@/lib/errors";
import { isSameOrigin } from "@/lib/origin";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403 });
  }
  try {
    const session = await getSession();
    if (session) await prisma.session.deleteMany({ where: { tokenHash: session.tokenHash } });
  } catch (error) {
    console.error("Logout session revoke failed", safeErrorLog(error));
  }
  const response = NextResponse.json({ success: true });
  const cookie = clearedSessionCookie();
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}
