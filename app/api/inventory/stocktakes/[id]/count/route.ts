import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { InventoryError, saveStocktakeCountPartial } from "@/lib/inventory";
import { NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canManageInventory } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401, headers: NO_STORE });
    if (!canManageInventory(actor.role)) return NextResponse.json({ error: "Nemate ovlast za inventuru." }, { status: 403, headers: NO_STORE });
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const lineId = String(body.lineId ?? "");
    const countedQuantity = Number(body.countedQuantity);
    if (!lineId || !Number.isFinite(countedQuantity) || countedQuantity < 0) {
      return NextResponse.json({ error: "Količina nije ispravna." }, { status: 400, headers: NO_STORE });
    }
    await saveStocktakeCountPartial(actor, id, lineId, countedQuantity);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof InventoryError) {
      return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE });
    }
    if (isMissingRelation(error)) {
      return NextResponse.json({ error: "Modul još nije u bazi. Primijenite migraciju." }, { status: 503, headers: NO_STORE });
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("stocktake-count", error);
      return NextResponse.json({ error: "Baza nije dostupna." }, { status: 503, headers: NO_STORE });
    }
    throw error;
  }
}
