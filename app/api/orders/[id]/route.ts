import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canManageInventory } from "@/lib/permissions";
import { PHASE2_FORBIDDEN, PHASE2_UNAUTH } from "@/lib/phase2-rules";
import { PURCHASE_ORDER_STATUSES, type PurchaseOrderStatusName } from "@/lib/purchase-order-rules";
import { transitionPurchaseOrder } from "@/lib/purchase-orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: PHASE2_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageInventory(actor.role)) return NextResponse.json({ error: PHASE2_FORBIDDEN }, { status: 403, headers: NO_STORE });
    const { id } = await context.params;
    const body = await request.json().catch(() => null) as { status?: string } | null;
    const status = body?.status;
    if (!status || !(PURCHASE_ORDER_STATUSES as readonly string[]).includes(status)) {
      return NextResponse.json({ error: "Status nije ispravan." }, { status: 400, headers: NO_STORE });
    }
    await transitionPurchaseOrder(actor, id, status as PurchaseOrderStatusName);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("orders-status", error);
  }
}
