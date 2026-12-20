import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { authenticateSlinavacRequest } from "@/lib/slinavci-access";
import { isSameOrigin } from "@/lib/origin";
import {
  createSlinavac,
  listSlinavci,
  recordSlinavacWebhook,
  resolveSlinavacLocation,
  SlinavciError,
} from "@/lib/slinavci";
import {
  buildSlinavacWebhookPayload,
  isAllowedSlinavac,
  resolvedSlinavacMime,
  safeSlinavacFileName,
  SLINAVAC_TYPE_ERROR,
  slinavacStorageKey,
} from "@/lib/slinavci-rules";
import { dispatchSlinavacWebhook } from "@/lib/slinavci-webhook";
import { deleteDocumentBytes, StorageError, storageConfigured, STORAGE_MISSING_MESSAGE, uploadDocumentBytes } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, private" };

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: NO_STORE });
}

function filesFromForm(form: FormData): File[] {
  const collected = [...form.getAll("file"), ...form.getAll("files")];
  return collected.filter((entry): entry is File => entry instanceof File && entry.size > 0);
}

async function notifyUpload(receipt: {
  id: string;
  companyId: string;
  locationName: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}) {
  const payload = buildSlinavacWebhookPayload({
    receiptId: receipt.id,
    companyId: receipt.companyId,
    locationName: receipt.locationName,
    fileName: receipt.fileName,
    mimeType: receipt.mimeType,
    sizeBytes: receipt.sizeBytes,
    createdAt: receipt.createdAt,
  });
  const result = await dispatchSlinavacWebhook(payload);
  if (result.ok && result.skipped) return;
  try {
    if (result.ok) await recordSlinavacWebhook(receipt.id, { sentAt: new Date(), error: null });
    else await recordSlinavacWebhook(receipt.id, { sentAt: undefined, error: result.error });
  } catch {
    // Upload already succeeded; webhook bookkeeping must not fail the request.
  }
}

export async function GET(request: Request) {
  const auth = await authenticateSlinavacRequest(request);
  if (auth.kind === "unauthenticated") return jsonError("Prijava je obavezna.", 401);
  if (auth.kind !== "session") return jsonError("Nemate ovlast za račune (izvan e-Računa).", 403);
  const status = new URL(request.url).searchParams.get("status") ?? undefined;
  try {
    const receipts = await listSlinavci(auth.user, status || undefined);
    return NextResponse.json({ receipts }, { headers: NO_STORE });
  } catch (error) {
    const message = error instanceof SlinavciError ? error.message : "Računi nisu učitani.";
    const code = error instanceof SlinavciError ? error.status : 400;
    return jsonError(message, code);
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError("Zahtjev nije prihvaćen.", 403);
  const auth = await authenticateSlinavacRequest(request);
  if (auth.kind === "unauthenticated") return jsonError("Prijava je obavezna.", 401);
  if (auth.kind !== "session") return jsonError("Nemate ovlast za račune (izvan e-Računa).", 403);
  if (!storageConfigured()) return jsonError(STORAGE_MISSING_MESSAGE, 503);

  const form = await request.formData();
  const files = filesFromForm(form);
  if (files.length === 0) return jsonError("Odaberite barem jedan račun.", 400);
  if (files.length > 12) return jsonError("Odjednom možete učitati najviše 12 datoteka.", 400);

  let location;
  try {
    location = await resolveSlinavacLocation(
      auth.user,
      String(form.get("locationId") ?? "").trim() || null,
      String(form.get("locationName") ?? form.get("note") ?? "").trim() || null,
    );
  } catch (error) {
    const message = error instanceof SlinavciError ? error.message : "Lokacija nije pronađena.";
    return jsonError(message, error instanceof SlinavciError ? error.status : 400);
  }

  const prepared: Array<{ file: File; bytes: Buffer; mimeType: string; fileName: string }> = [];
  for (const file of files) {
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!isAllowedSlinavac(file.type, bytes.length, file.name, bytes)) {
      return jsonError(SLINAVAC_TYPE_ERROR, 400);
    }
    prepared.push({
      file,
      bytes,
      mimeType: resolvedSlinavacMime(file.type, file.name, bytes),
      fileName: safeSlinavacFileName(file.name),
    });
  }

  const created = [];
  for (const item of prepared) {
    const { bytes, mimeType, fileName } = item;
    const id = randomUUID();
    const storageKey = slinavacStorageKey(auth.user.companyId, id, fileName);
    try {
      await uploadDocumentBytes(storageKey, bytes, mimeType);
    } catch (error) {
      const message = error instanceof StorageError ? error.message : "Spremanje datoteke nije uspjelo. Provjerite privatni bucket documents.";
      return jsonError(message, 502);
    }
    try {
      const receipt = await createSlinavac(auth.user, {
        id,
        locationId: location?.id ?? null,
        fileName,
        mimeType,
        sizeBytes: bytes.length,
        storageKey,
      });
      created.push(receipt);
    } catch (error) {
      await deleteDocumentBytes(storageKey);
      const message = error instanceof SlinavciError ? error.message : "Račun nije spremljen.";
      return jsonError(message, error instanceof SlinavciError ? error.status : 400);
    }
  }

  await Promise.all(created.map((receipt) => notifyUpload(receipt)));
  return NextResponse.json({ receipts: created }, { status: 201, headers: NO_STORE });
}
