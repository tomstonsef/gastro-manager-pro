import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { issueKioskQr, readKioskDevice } from "@/lib/clock-kiosk";
import { moduleFailure, NO_STORE } from "@/lib/module-http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const device = await readKioskDevice();
    if (!device) return NextResponse.json({ error: "Kiosk nije aktiviran." }, { status: 401, headers: NO_STORE });
    const issued = await issueKioskQr(device);
    const origin = new URL(request.url).origin;
    const url = `${origin}/clock/scan?t=${encodeURIComponent(issued.ticket)}`;
    const svg = await QRCode.toString(url, { type: "svg", margin: 1, width: 280 });
    return NextResponse.json({ svg, expiresAt: issued.expiresAt, ttlMs: issued.ttlMs }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("kiosk-qr", error);
  }
}
