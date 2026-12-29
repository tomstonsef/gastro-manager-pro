import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageFinance } from "@/lib/permissions";
import { exportWeeklyResult, parseYearParam } from "@/lib/weekly-result";
import { WEEKLY_RESULT_FORBIDDEN, WEEKLY_RESULT_UNAUTH } from "@/lib/weekly-result-rules";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx";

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
    const packed = await exportWeeklyResult(actor, {
      year: parseYearParam(url.searchParams.get("year"), Number(today.slice(0, 4))),
      week: url.searchParams.get("week"),
      locationId: url.searchParams.get("location"),
      today,
      basis: url.searchParams.get("basis"),
    });
    return new NextResponse(new Uint8Array(packed.bytes), {
      headers: {
        "Content-Type": XLSX_CONTENT_TYPE,
        "Content-Disposition": `attachment; filename="${packed.fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return moduleFailure("weekly-result-export", error);
  }
}
