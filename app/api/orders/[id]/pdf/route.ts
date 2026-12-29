import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { canManageInventory } from "@/lib/permissions";
import { purchaseOrderPdf } from "@/lib/purchase-order-pdf";
import { getPurchaseOrder, serializeOrder } from "@/lib/purchase-orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401, headers: NO_STORE });
    if (!canManageInventory(actor.role)) return NextResponse.json({ error: "Nemate ovlast za narudžbe." }, { status: 403, headers: NO_STORE });
    const { id } = await context.params;
    const order = serializeOrder(await getPurchaseOrder(actor, id));
    const bytes = await purchaseOrderPdf(order);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        ...NO_STORE,
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${order.orderNumber}.pdf"`,
      },
    });
  } catch (error) {
    return moduleFailure("orders-pdf", error);
  }
}
