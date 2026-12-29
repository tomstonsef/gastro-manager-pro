import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { zagrebDay } from "@/lib/ops-rules";
import { exportMenuEngineering } from "@/lib/phase3";
import { PHASE3_FORBIDDEN, PHASE3_UNAUTH } from "@/lib/phase3-rules";
import { canManageFoodCost } from "@/lib/permissions";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: PHASE3_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageFoodCost(actor.role)) return NextResponse.json({ error: PHASE3_FORBIDDEN }, { status: 403, headers: NO_STORE });
    const url = new URL(request.url);
    const packed = await exportMenuEngineering(actor, {
      grain: url.searchParams.get("grain") === "month" ? "month" : "week",
      date: url.searchParams.get("date") || zagrebDay(new Date()),
      locationId: url.searchParams.get("location"),
      brandId: url.searchParams.get("brand"),
    });
    return new NextResponse(new Uint8Array(packed.bytes), {
      headers: {
        "Content-Type": XLSX_CONTENT_TYPE,
        "Content-Disposition": `attachment; filename="${packed.fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return moduleFailure("menu-engineering-export", error);
  }
}
