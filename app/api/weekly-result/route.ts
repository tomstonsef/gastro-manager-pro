import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageFinance } from "@/lib/permissions";
import { loadWeeklyResult, parseYearParam } from "@/lib/weekly-result";
import { WEEKLY_RESULT_FORBIDDEN, WEEKLY_RESULT_UNAUTH } from "@/lib/weekly-result-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: WEEKLY_RESULT_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageFinance(actor.role)) {
      return NextResponse.json({ error: WEEKLY_RESULT_FORBIDDEN }, { status: 403, headers: NO_STORE });
    }
    const url = new URL(request.url);
    const today = zagrebDay(new Date());
    const week = url.searchParams.get("week");
    const yearFromWeek = week && /^\d{4}-W\d{2}$/.test(week) ? Number(week.slice(0, 4)) : Number(today.slice(0, 4));
    const year = parseYearParam(url.searchParams.get("year"), yearFromWeek);
    const locationId = url.searchParams.get("location");
    const basis = url.searchParams.get("basis");
    const bundle = await loadWeeklyResult(actor, { year, week, locationId, today, basis });
    if (week) {
      return NextResponse.json({ year: bundle.year, basis: bundle.basis, week: bundle.selected, locationId: bundle.locationId }, { headers: NO_STORE });
    }
    return NextResponse.json(bundle, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("weekly-result", error);
  }
}
