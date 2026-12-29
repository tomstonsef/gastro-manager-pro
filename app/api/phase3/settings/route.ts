import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { savePhase3Settings } from "@/lib/phase3";
import { PHASE3_UNAUTH } from "@/lib/phase3-rules";
import { canManageCompany } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: PHASE3_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageCompany(actor.role)) return NextResponse.json({ error: "Postavke mijenjaju vlasnik i administrator." }, { status: 403, headers: NO_STORE });
    const body = await request.json().catch(() => ({}));
    const result = await savePhase3Settings(actor, body as Record<string, unknown>);
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("phase3-settings", error);
  }
}
