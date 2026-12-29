import { NextResponse } from "next/server";
import { kioskCookie } from "@/lib/clock-kiosk";
import { hashSecret } from "@/lib/clock-crypto";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (!token) return NextResponse.redirect(new URL("/kiosk", request.url));
  const device = await prisma.clockKioskDevice.findUnique({ where: { tokenHash: hashSecret(token) } });
  if (!device || device.revokedAt) return NextResponse.redirect(new URL("/kiosk", request.url));
  const response = NextResponse.redirect(new URL("/kiosk", request.url));
  const cookie = kioskCookie(token);
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}
