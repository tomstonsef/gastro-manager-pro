import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canManageInventory } from "@/lib/permissions";
import { PHASE2_FORBIDDEN, PHASE2_UNAUTH } from "@/lib/phase2-rules";
import { createDraftOrdersFromSuggestions } from "@/lib/purchase-orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: PHASE2_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageInventory(actor.role)) return NextResponse.json({ error: PHASE2_FORBIDDEN }, { status: 403, headers: NO_STORE });
    const body = await request.json().catch(() => null) as { locationId?: string } | null;
    const ids = await createDraftOrdersFromSuggestions(actor, body?.locationId);
    return NextResponse.json({ ids }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("orders-draft", error);
  }
}
