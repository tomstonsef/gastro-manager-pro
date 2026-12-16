import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isSameOrigin } from "@/lib/origin";
import { deleteWoltBrand, updateWoltBrand } from "@/lib/wolt";
import { NO_STORE, readWoltId, woltFailure } from "@/lib/wolt-http";
import { readBrandPatch } from "@/lib/wolt-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  const id = await readWoltId(context.params);
  if (!id) return NextResponse.json({ error: "Brend nije pronađen." }, { status: 404, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    const parsed = readBrandPatch(await request.json().catch(() => null));
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE });
    await updateWoltBrand(actor, id, parsed.value);
    return NextResponse.json({ id }, { headers: NO_STORE });
  } catch (error) {
    return woltFailure(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  const id = await readWoltId(context.params);
  if (!id) return NextResponse.json({ error: "Brend nije pronađen." }, { status: 404, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    await deleteWoltBrand(actor, id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return woltFailure(error);
  }
}
