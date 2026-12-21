import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageSupplierSpending } from "@/lib/permissions";
import { exportSupplierSpending } from "@/lib/supplier-spending";
import {
  currentSpendPeriod,
  parseYearMonth,
  SUPPLIER_SPEND_FORBIDDEN,
  SUPPLIER_SPEND_UNAUTH,
} from "@/lib/supplier-spending-rules";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: SUPPLIER_SPEND_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageSupplierSpending(actor.role)) {
      return NextResponse.json({ error: SUPPLIER_SPEND_FORBIDDEN }, { status: 403, headers: NO_STORE });
    }
    const url = new URL(request.url);
    const period = parseYearMonth(url.searchParams.get("year"), url.searchParams.get("month"), currentSpendPeriod(zagrebDay(new Date())));
    if (!period) return NextResponse.json({ error: "Godina ili mjesec nisu ispravni." }, { status: 400, headers: NO_STORE });
    const packed = await exportSupplierSpending(actor, period);
    return new NextResponse(new Uint8Array(packed.bytes), {
      headers: {
        "Content-Type": XLSX_CONTENT_TYPE,
        "Content-Disposition": `attachment; filename="${packed.fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return moduleFailure("supplier-spending-export", error);
  }
}
