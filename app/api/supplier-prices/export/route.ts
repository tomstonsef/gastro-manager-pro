import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { exportSupplierPrices } from "@/lib/food-cost";
import { FOOD_COST_FORBIDDEN, FOOD_COST_UNAUTH } from "@/lib/food-cost-rules";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { canManageFoodCost } from "@/lib/permissions";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: FOOD_COST_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageFoodCost(actor.role)) return NextResponse.json({ error: FOOD_COST_FORBIDDEN }, { status: 403, headers: NO_STORE });
    const packed = await exportSupplierPrices(actor);
    return new NextResponse(new Uint8Array(packed.bytes), {
      headers: {
        "Content-Type": XLSX_CONTENT_TYPE,
        "Content-Disposition": `attachment; filename="${packed.fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return moduleFailure("supplier-prices-export", error);
  }
}
