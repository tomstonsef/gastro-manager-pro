import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { loadWeeklyAlerts } from "@/lib/phase3";
import { PHASE3_FORBIDDEN, PHASE3_UNAUTH } from "@/lib/phase3-rules";
import { canManageFinance } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: PHASE3_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageFinance(actor.role)) return NextResponse.json({ error: PHASE3_FORBIDDEN }, { status: 403, headers: NO_STORE });
    const url = new URL(request.url);
    const summary = await loadWeeklyAlerts(actor, {
      today: url.searchParams.get("today") ?? undefined,
      locationId: url.searchParams.get("location"),
      week: url.searchParams.get("week"),
    });
    return NextResponse.json(summary, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("weekly-alerts", error);
  }
}
