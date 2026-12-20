import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { cancelLeaveRequest, decideLeaveRequest, getLeaveRequest } from "@/lib/leave";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canManageLeave } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401, headers: NO_STORE });
    const { id } = await context.params;
    const row = await getLeaveRequest(actor, id);
    if (!row) return NextResponse.json({ error: "Zahtjev nije pronađen." }, { status: 404, headers: NO_STORE });
    return NextResponse.json({ request: row }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("leave", error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401, headers: NO_STORE });
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const action = body && typeof body === "object" ? String((body as { action?: unknown }).action ?? "") : "";
    const note = body && typeof body === "object" ? String((body as { decisionNote?: unknown }).decisionNote ?? "") : "";
    if (action === "approve" || action === "reject") {
      if (!canManageLeave(actor.role)) {
        return NextResponse.json({ error: "Nemate ovlast za odobravanje zahtjeva." }, { status: 403, headers: NO_STORE });
      }
      await decideLeaveRequest(actor, id, action === "approve", note);
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    }
    if (action === "cancel") {
      await cancelLeaveRequest(actor, id);
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    }
    return NextResponse.json({ error: "Radnja nije ispravna." }, { status: 400, headers: NO_STORE });
  } catch (error) {
    return moduleFailure("leave", error);
  }
}
