import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { deleteCompliance, getCompliance } from "@/lib/compliance";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canManageCompliance, canViewCompliance } from "@/lib/permissions";
import { deleteDocumentBytes } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    if (!canViewCompliance(actor.role)) {
      return NextResponse.json({ error: "Nemate ovlast za rokove i ateste." }, { status: 403, headers: NO_STORE });
    }
    const { id } = await context.params;
    const row = await getCompliance(actor, id);
    if (!row) return NextResponse.json({ error: "Zapis nije pronađen." }, { status: 404, headers: NO_STORE });
    return NextResponse.json({ record: row }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("compliance", error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    if (!canManageCompliance(actor.role)) {
      return NextResponse.json({ error: "Nemate ovlast za brisanje rokova i atesta." }, { status: 403, headers: NO_STORE });
    }
    const { id } = await context.params;
    const existing = await deleteCompliance(actor, id);
    if (existing.storagePath) await deleteDocumentBytes(existing.storagePath);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("compliance", error);
  }
}
