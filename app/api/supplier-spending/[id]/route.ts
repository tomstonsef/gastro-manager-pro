import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canManageSupplierSpending } from "@/lib/permissions";
import { deleteSupplierSpendEntry } from "@/lib/supplier-spending";
import { SUPPLIER_SPEND_FORBIDDEN, SUPPLIER_SPEND_UNAUTH } from "@/lib/supplier-spending-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: SUPPLIER_SPEND_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageSupplierSpending(actor.role)) {
      return NextResponse.json({ error: SUPPLIER_SPEND_FORBIDDEN }, { status: 403, headers: NO_STORE });
    }
    const { id } = await context.params;
    if (!id) return NextResponse.json({ error: "Unos nije pronađen." }, { status: 404, headers: NO_STORE });
    await deleteSupplierSpendEntry(actor, id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("supplier-spending", error);
  }
}
