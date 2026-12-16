import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { DocumentCategory } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { parseDateOnly } from "@/lib/employee-input";
import { OpsError, saveDocumentRecord } from "@/lib/ops";
import { DOCUMENT_LABELS, isAllowedDocument } from "@/lib/ops-rules";
import { DOCUMENT_BUCKET, storageClient, STORAGE_MISSING_MESSAGE } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401 });
  const client = storageClient();
  if (!client) return NextResponse.json({ error: STORAGE_MISSING_MESSAGE }, { status: 503 });
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Odaberite PDF ili fotografiju." }, { status: 400 });
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!isAllowedDocument(file.type, bytes.length)) {
    return NextResponse.json({ error: "Dozvoljeni su PDF, JPG, PNG i WEBP do 4 MB." }, { status: 400 });
  }
  const category = String(form.get("category") ?? "OTHER");
  if (!(category in DOCUMENT_LABELS)) return NextResponse.json({ error: "Kategorija nije ispravna." }, { status: 400 });
  const id = randomUUID();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "dokument";
  const storagePath = `${actor.companyId}/${id}/${safeName}`;
  const uploaded = await client.storage.from(DOCUMENT_BUCKET).upload(storagePath, bytes, { contentType: file.type, upsert: false });
  if (uploaded.error) {
    return NextResponse.json({ error: "Spremanje datoteke nije uspjelo. Provjerite privatni bucket documents." }, { status: 502 });
  }
  try {
    await saveDocumentRecord(actor, {
      id,
      locationId: String(form.get("locationId") ?? ""),
      userId: String(form.get("userId") ?? ""),
      category: category as DocumentCategory,
      title: String(form.get("title") ?? ""),
      fileName: safeName,
      storagePath,
      mimeType: file.type,
      sizeBytes: bytes.length,
      expiresOn: parseDateOnly(String(form.get("expiresOn") ?? "")),
    });
  } catch (error) {
    await client.storage.from(DOCUMENT_BUCKET).remove([storagePath]);
    const message = error instanceof OpsError ? error.message : "Dokument nije spremljen.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
  return NextResponse.redirect(new URL("/documents", request.url), 303);
}
