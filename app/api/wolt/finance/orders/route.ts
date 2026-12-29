import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { canManageWolt } from "@/lib/permissions";
import { loadWoltFinanceOrders } from "@/lib/wolt-finance";
import { WOLT_FINANCE_FORBIDDEN, WOLT_FINANCE_UNAUTH } from "@/lib/wolt-finance-rules";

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
    const periodId = url.searchParams.get("period") ?? "";
    if (!/^[a-z0-9]+$/i.test(periodId) || periodId.length < 8 || periodId.length > 64) {
      return NextResponse.json({ error: "Odaberite razdoblje." }, { status: 400, headers: NO_STORE });
    }
    const page = Number(url.searchParams.get("page") ?? "1");
    const bundle = await loadWoltFinanceOrders(actor, {
      periodId,
      page: Number.isInteger(page) ? page : 1,
    });
    return NextResponse.json(bundle, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("wolt-finance-orders", error);
  }
}
