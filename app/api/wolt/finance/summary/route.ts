import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageWolt } from "@/lib/permissions";
import { loadWoltFinance } from "@/lib/wolt-finance";
import { resolveFinanceFilter, WOLT_FINANCE_FORBIDDEN, WOLT_FINANCE_UNAUTH } from "@/lib/wolt-finance-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: WOLT_FINANCE_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageWolt(actor.role)) {
      return NextResponse.json({ error: WOLT_FINANCE_FORBIDDEN }, { status: 403, headers: NO_STORE });
    }
    const url = new URL(request.url);
    const resolved = resolveFinanceFilter({
      preset: url.searchParams.get("preset"),
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
      year: url.searchParams.get("year"),
      month: url.searchParams.get("month"),
      brand: url.searchParams.get("brand"),
      today: zagrebDay(new Date()),
    });
    if (!resolved.ok) return NextResponse.json({ error: resolved.error }, { status: 400, headers: NO_STORE });
    const bundle = await loadWoltFinance(actor, resolved.filter);
    return NextResponse.json({
      from: bundle.filter.from,
      to: bundle.filter.to,
      brand: bundle.filter.brandId ?? null,
      kpis: bundle.kpis,
      monthly: bundle.monthly,
      periods: bundle.periods,
      lastImportedAt: bundle.lastImportedAt,
    }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("wolt-finance-summary", error);
  }
}
