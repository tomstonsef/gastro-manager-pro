import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canManageCompany, canManageFinance } from "@/lib/permissions";
import { deleteFixedCost, saveFixedCost } from "@/lib/weekly-result";
import { WEEKLY_RESULT_FORBIDDEN, WEEKLY_RESULT_UNAUTH, WEEKLY_RESULT_WRITE_FORBIDDEN } from "@/lib/weekly-result-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: WEEKLY_RESULT_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageFinance(actor.role)) return NextResponse.json({ error: WEEKLY_RESULT_FORBIDDEN }, { status: 403, headers: NO_STORE });
    if (!canManageCompany(actor.role)) return NextResponse.json({ error: WEEKLY_RESULT_WRITE_FORBIDDEN }, { status: 403, headers: NO_STORE });
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const saved = await saveFixedCost(actor, body, id);
    return NextResponse.json({ id: saved }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("weekly-result-fixed-cost", error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: WEEKLY_RESULT_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageFinance(actor.role)) return NextResponse.json({ error: WEEKLY_RESULT_FORBIDDEN }, { status: 403, headers: NO_STORE });
    if (!canManageCompany(actor.role)) return NextResponse.json({ error: WEEKLY_RESULT_WRITE_FORBIDDEN }, { status: 403, headers: NO_STORE });
    const { id } = await context.params;
    await deleteFixedCost(actor, id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("weekly-result-fixed-cost", error);
  }
}
