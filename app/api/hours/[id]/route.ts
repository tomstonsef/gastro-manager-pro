import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError, safeErrorLog } from "@/lib/errors";
import { mapEntry } from "@/lib/hours";
import { deleteTimeEntry, OpsError, saveGridTimeEntry } from "@/lib/ops";
import { addIsoDays, combineDateAndTime } from "@/lib/ops-rules";
import { isSameOrigin } from "@/lib/origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  const id = await readId(context.params);
  if (!id) return NextResponse.json({ error: "Evidencija nije pronađena." }, { status: 404, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    const parsed = readBody(await request.json().catch(() => null));
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE });
    const saved = await saveGridTimeEntry(actor, { ...parsed.value, id });
    return NextResponse.json({ log: mapEntry(saved) }, { headers: NO_STORE });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  const id = await readId(context.params);
  if (!id) return NextResponse.json({ error: "Evidencija nije pronađena." }, { status: 404, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    await deleteTimeEntry(actor, id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return failure(error);
  }
}

async function readId(params: Promise<{ id: string }>) {
  const { id } = await params;
  return /^[a-z0-9]+$/i.test(id) && id.length <= 64 ? id : null;
}

function readBody(input: unknown): { ok: true; value: Omit<Parameters<typeof saveGridTimeEntry>[1], "id"> } | { ok: false; error: string } {
  if (!input || typeof input !== "object") return { ok: false, error: "Provjerite unesene podatke." };
  const body = input as Record<string, unknown>;
  const date = typeof body.date === "string" ? body.date : "";
  const startTime = typeof body.startTime === "string" ? body.startTime.slice(0, 5) : "";
  const endTime = typeof body.endTime === "string" ? body.endTime.slice(0, 5) : "";
  const locationId = typeof body.locationId === "string" ? body.locationId.trim() : "";
  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";
  const kind = body.kind === "OVERTIME" ? "OVERTIME" : body.kind === "CLOCK" || body.kind === undefined ? "CLOCK" : null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime) || !locationId || !userId || !kind) {
    return { ok: false, error: "Provjerite datum, vrijeme, lokaciju i zaposlenika." };
  }
  const startedAt = combineDateAndTime(date, startTime);
  let endedAt = combineDateAndTime(date, endTime);
  if (startedAt && endedAt && endedAt <= startedAt) endedAt = combineDateAndTime(addIsoDays(date, 1), endTime);
  if (!startedAt || !endedAt) return { ok: false, error: "Vrijeme mora biti u obliku HH:mm." };
  return { ok: true, value: { userId, locationId, kind, startedAt, endedAt, note } };
}

function failure(error: unknown) {
  if (error instanceof OpsError) {
    const status = error.message.includes("nije pronađena") ? 404 : /ovlast|vlastit|Prošle|opsegu/.test(error.message) ? 403 : 400;
    return NextResponse.json({ error: error.message }, { status, headers: NO_STORE });
  }
  if (isDatabaseUnavailable(error)) {
    logDatabaseError("hours", error);
    return NextResponse.json({ error: "Baza nije dostupna." }, { status: 503, headers: NO_STORE });
  }
  if (isAuthSecretError(error)) return NextResponse.json({ error: "AUTH_SECRET nije ispravan." }, { status: 500, headers: NO_STORE });
  console.error("[hours]", safeErrorLog(error));
  return NextResponse.json({ error: "Evidencija se nije mogla obraditi." }, { status: 500, headers: NO_STORE });
}
