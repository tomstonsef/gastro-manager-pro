import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canLogWaste, canManageInventory } from "@/lib/permissions";
import { PHASE2_UNAUTH } from "@/lib/phase2-rules";
import { deleteWasteEntry, saveWasteEntry } from "@/lib/waste";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: PHASE2_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canLogWaste(actor.role)) return NextResponse.json({ error: "Nemate ovlast za unos otpada." }, { status: 403, headers: NO_STORE });
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "JSON nije ispravan." }, { status: 400, headers: NO_STORE });
    const id = await saveWasteEntry(actor, body);
    return NextResponse.json({ id }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("waste-save", error);
  }
}

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: PHASE2_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageInventory(actor.role)) return NextResponse.json({ error: "Brisanje otpada rade vlasnik, administrator i voditelj." }, { status: 403, headers: NO_STORE });
    const body = await request.json().catch(() => null) as { id?: string } | null;
    if (!body?.id) return NextResponse.json({ error: "Zapis nije odabran." }, { status: 400, headers: NO_STORE });
    await deleteWasteEntry(actor, body.id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("waste-delete", error);
  }
}
