import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ClockCryptoError } from "@/lib/clock-crypto";
import { ClockKioskError, correctClockEvent } from "@/lib/clock-kiosk";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401, headers: NO_STORE });
    const body = await request.json().catch(() => ({}));
    await correctClockEvent(actor, {
      eventId: String(body.eventId ?? ""),
      startedAt: String(body.startedAt ?? ""),
      endedAt: body.endedAt ? String(body.endedAt) : null,
      reason: String(body.reason ?? ""),
    });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof ClockKioskError || error instanceof ClockCryptoError) {
      return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE });
    }
    return moduleFailure("clock-correct", error);
  }
}
