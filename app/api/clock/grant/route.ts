import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ClockKioskError, grantClockOverview, revokeClockOverview, revokeKiosk } from "@/lib/clock-kiosk";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401, headers: NO_STORE });
    const body = await request.json().catch(() => ({}));
    if (body.action === "revoke-kiosk") await revokeKiosk(actor, String(body.deviceId ?? ""));
    else if (body.action === "revoke") await revokeClockOverview(actor, String(body.userId ?? ""));
    else await grantClockOverview(actor, String(body.userId ?? ""));
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof ClockKioskError) return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE });
    return moduleFailure("clock-grant", error);
  }
}
