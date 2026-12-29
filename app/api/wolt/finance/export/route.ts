import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageWolt } from "@/lib/permissions";
import { exportWoltFinance } from "@/lib/wolt-finance";
import { resolveFinanceFilter, WOLT_FINANCE_FORBIDDEN, WOLT_FINANCE_UNAUTH } from "@/lib/wolt-finance-rules";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx";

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
    const packed = await exportWoltFinance(actor, resolved.filter);
    return new NextResponse(new Uint8Array(packed.bytes), {
      headers: {
        "Content-Type": XLSX_CONTENT_TYPE,
        "Content-Disposition": `attachment; filename="${packed.fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return moduleFailure("wolt-finance-export", error);
  }
}
