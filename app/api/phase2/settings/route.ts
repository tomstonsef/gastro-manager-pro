import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canManagePhase2Ops } from "@/lib/permissions";
import { savePhase2Settings } from "@/lib/phase2";
import { PHASE2_FORBIDDEN, PHASE2_UNAUTH } from "@/lib/phase2-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: PHASE2_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManagePhase2Ops(actor.role)) return NextResponse.json({ error: PHASE2_FORBIDDEN }, { status: 403, headers: NO_STORE });
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "JSON nije ispravan." }, { status: 400, headers: NO_STORE });
    const settings = await savePhase2Settings(actor, body);
    return NextResponse.json({ settings }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("phase2-settings", error);
  }
}
