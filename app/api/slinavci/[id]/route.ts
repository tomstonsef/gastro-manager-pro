import { NextResponse } from "next/server";
import { authenticateSlinavacRequest } from "@/lib/slinavci-access";
import { isSameOrigin } from "@/lib/origin";
import {
  deleteSlinavac,
  getSlinavac,
  getSlinavacByIdForWebhook,
  serializeSlinavac,
  SlinavciError,
  updateSlinavac,
} from "@/lib/slinavci";
import { parseSlinavacPatch } from "@/lib/slinavci-rules";
import { deleteDocumentBytes } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, private" };

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: NO_STORE });
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await authenticateSlinavacRequest(request, true);
  if (auth.kind === "unauthenticated") return jsonError("Prijava je obavezna.", 401);
  if (auth.kind === "forbidden") return jsonError("Nemate ovlast za račune (izvan e-Računa).", 403);
  const { id } = await context.params;
  try {
    if (auth.kind === "webhook") {
      const row = await getSlinavacByIdForWebhook(id);
      if (!row) return jsonError("Račun nije pronađen.", 404);
      return NextResponse.json({ receipt: serializeSlinavac(row) }, { headers: NO_STORE });
    }
    const receipt = await getSlinavac(auth.user, id);
    if (!receipt) return jsonError("Račun nije pronađen.", 404);
    return NextResponse.json({ receipt }, { headers: NO_STORE });
  } catch (error) {
    const message = error instanceof SlinavciError ? error.message : "Račun nije učitan.";
    return jsonError(message, error instanceof SlinavciError ? error.status : 400);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return jsonError("Zahtjev nije prihvaćen.", 403);
  const auth = await authenticateSlinavacRequest(request, true);
  if (auth.kind === "unauthenticated") return jsonError("Prijava je obavezna.", 401);
  if (auth.kind === "forbidden") return jsonError("Nemate ovlast za račune (izvan e-Računa).", 403);
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  try {
    const patch = parseSlinavacPatch(body);
    const receipt =
      auth.kind === "webhook" ? await updateSlinavac(null, id, patch) : await updateSlinavac(auth.user, id, patch);
    return NextResponse.json({ receipt }, { headers: NO_STORE });
  } catch (error) {
    const message = error instanceof SlinavciError || error instanceof Error ? error.message : "Račun nije spremljen.";
    const status = error instanceof SlinavciError ? error.status : 400;
    return jsonError(message, status);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return jsonError("Zahtjev nije prihvaćen.", 403);
  const auth = await authenticateSlinavacRequest(request);
  if (auth.kind === "unauthenticated") return jsonError("Prijava je obavezna.", 401);
  if (auth.kind !== "session") return jsonError("Nemate ovlast za račune (izvan e-Računa).", 403);
  const { id } = await context.params;
  try {
    const existing = await deleteSlinavac(auth.user, id);
    await deleteDocumentBytes(existing.storageKey);
    return NextResponse.json({ id }, { headers: NO_STORE });
  } catch (error) {
    const message = error instanceof SlinavciError ? error.message : "Račun nije obrisan.";
    return jsonError(message, error instanceof SlinavciError ? error.status : 400);
  }
}
