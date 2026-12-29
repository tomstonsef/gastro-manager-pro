import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { saveIngredient, saveRecipe } from "@/lib/food-cost";
import { FOOD_COST_FORBIDDEN, FOOD_COST_UNAUTH } from "@/lib/food-cost-rules";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canManageFoodCost } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: FOOD_COST_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageFoodCost(actor.role)) return NextResponse.json({ error: FOOD_COST_FORBIDDEN }, { status: 403, headers: NO_STORE });
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "JSON nije ispravan." }, { status: 400, headers: NO_STORE });
    const id = body.kind === "ingredient" || body.entity === "ingredient"
      ? await saveIngredient(actor, body)
      : await saveRecipe(actor, body);
    return NextResponse.json({ id }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("recipes-save", error);
  }
}
