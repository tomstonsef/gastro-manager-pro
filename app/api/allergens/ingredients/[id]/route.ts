import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { saveIngredientAllergens } from "@/lib/phase3";
import { PHASE3_FORBIDDEN, PHASE3_UNAUTH } from "@/lib/phase3-rules";
import { canManageFoodCost } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: PHASE3_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageFoodCost(actor.role)) return NextResponse.json({ error: PHASE3_FORBIDDEN }, { status: 403, headers: NO_STORE });
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const allergens = Array.isArray(body.allergens) ? body.allergens.map(String) : [];
    const result = await saveIngredientAllergens(actor, id, allergens);
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("allergens-ingredient", error);
  }
}
