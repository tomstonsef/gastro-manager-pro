import { NextResponse } from "next/server";
import { ClockKioskError, punchFromKiosk } from "@/lib/clock-kiosk";
import { ClockCryptoError } from "@/lib/clock-crypto";
import { clientIp } from "@/lib/ip";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const body = await request.json().catch(() => ({}));
    const result = await punchFromKiosk(String(body.pin ?? ""), clientIp(request));
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof ClockKioskError || error instanceof ClockCryptoError) {
      return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE });
    }
    return moduleFailure("kiosk-clock", error);
  }
}
