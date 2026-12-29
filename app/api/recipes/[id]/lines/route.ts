import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { deleteRecipeLine, saveRecipeLine } from "@/lib/food-cost";
import { FOOD_COST_FORBIDDEN, FOOD_COST_UNAUTH } from "@/lib/food-cost-rules";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canManageFoodCost } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: FOOD_COST_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageFoodCost(actor.role)) return NextResponse.json({ error: FOOD_COST_FORBIDDEN }, { status: 403, headers: NO_STORE });
    const { id } = await context.params;
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "JSON nije ispravan." }, { status: 400, headers: NO_STORE });
    const lineId = await saveRecipeLine(actor, id, body);
    return NextResponse.json({ id: lineId }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("recipe-lines", error);
  }
}

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: FOOD_COST_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageFoodCost(actor.role)) return NextResponse.json({ error: FOOD_COST_FORBIDDEN }, { status: 403, headers: NO_STORE });
    const body = await request.json().catch(() => null) as { id?: string } | null;
    if (!body?.id) return NextResponse.json({ error: "Nedostaje stavka." }, { status: 400, headers: NO_STORE });
    await deleteRecipeLine(actor, body.id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("recipe-lines-delete", error);
  }
}
