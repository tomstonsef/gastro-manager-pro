import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { DocumentCategory } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { canSetRestrictedDocuments, defaultRestrictedToOwnerManager, safeDocumentReturnTo } from "@/lib/document-access";
import { parseDateOnly } from "@/lib/employee-input";
import { OpsError, saveDocumentRecord, saveSanitaryCard } from "@/lib/ops";
import { DOCUMENT_LABELS, DOCUMENT_TYPE_ERROR, isAllowedDocument, resolvedDocumentMime, restrictedFlagFromForm } from "@/lib/ops-rules";
import { isSameOrigin } from "@/lib/origin";
import { canManageEmployees } from "@/lib/permissions";
import { deleteDocumentBytes, StorageError, storageConfigured, STORAGE_MISSING_MESSAGE, uploadDocumentBytes } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function restrictedFromUpload(
  role: Parameters<typeof canSetRestrictedDocuments>[0],
  category: string,
  userId: string,
  form: FormData,
) {
  const fallback = defaultRestrictedToOwnerManager({ category, userId });
  if (!canSetRestrictedDocuments(role)) return fallback || category === "EVIDENCIJA_RADA";
  const values = form.getAll("restrictedToOwnerManager");
  if (values.length === 0) return fallback;
  return restrictedFlagFromForm(values);
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403 });
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401 });
  if (!canManageEmployees(actor.role)) {
    return NextResponse.json({ error: "Nemate ovlast za prijenos dokumenata." }, { status: 403 });
  }
  const form = await request.formData();
  const file = form.get("file");
  const hasFile = file instanceof File && file.size > 0;
  if (hasFile && !storageConfigured()) return NextResponse.json({ error: STORAGE_MISSING_MESSAGE }, { status: 503 });
  let stored: { fileName: string; storagePath: string; mimeType: string; sizeBytes: number } | null = null;
  const id = randomUUID();
  if (hasFile && file instanceof File) {
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!isAllowedDocument(file.type, bytes.length, file.name)) {
      return NextResponse.json({ error: DOCUMENT_TYPE_ERROR }, { status: 400 });
    }
    const mimeType = resolvedDocumentMime(file.type, file.name);
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "dokument";
    const storagePath = `${actor.companyId}/${id}/${safeName}`;
    try {
      await uploadDocumentBytes(storagePath, bytes, mimeType);
    } catch (error) {
      const message = error instanceof StorageError ? error.message : "Spremanje datoteke nije uspjelo. Provjerite privatni bucket documents.";
      return NextResponse.json({ error: message }, { status: 502 });
    }
    stored = { fileName: safeName, storagePath, mimeType, sizeBytes: bytes.length };
  }
  const category = String(form.get("category") ?? "OSTALO");
  if (!(category in DOCUMENT_LABELS)) {
    if (stored) await deleteDocumentBytes(stored.storagePath);
    return NextResponse.json({ error: "Kategorija nije ispravna." }, { status: 400 });
  }
  try {
    if (form.get("sanitary") === "1") {
      await saveSanitaryCard(actor, {
        id,
        userId: String(form.get("userId") ?? ""),
        locationId: String(form.get("locationId") ?? ""),
        expiresOn: parseDateOnly(String(form.get("expiresOn") ?? "")),
        fileName: stored?.fileName ?? null,
        storagePath: stored?.storagePath ?? null,
        mimeType: stored?.mimeType ?? null,
        sizeBytes: stored?.sizeBytes ?? null,
      });
    } else {
      await saveDocumentRecord(actor, {
        id,
        locationId: String(form.get("locationId") ?? ""),
        userId: String(form.get("userId") ?? ""),
        supplierId: String(form.get("supplierId") ?? ""),
        category: category as DocumentCategory,
        title: String(form.get("title") ?? ""),
        fileName: stored?.fileName ?? null,
        storagePath: stored?.storagePath ?? null,
        mimeType: stored?.mimeType ?? null,
        sizeBytes: stored?.sizeBytes ?? null,
        documentNumber: String(form.get("documentNumber") ?? ""),
        issueDate: parseDateOnly(String(form.get("issueDate") ?? "")),
        expiresOn: parseDateOnly(String(form.get("expiresOn") ?? "")),
        notes: String(form.get("notes") ?? ""),
        restrictedToOwnerManager: restrictedFromUpload(actor.role, category, String(form.get("userId") ?? ""), form),
      });
    }
  } catch (error) {
    if (stored) await deleteDocumentBytes(stored.storagePath);
    const message = error instanceof OpsError ? error.message : "Dokument nije spremljen.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
  const fallback = form.get("sanitary") === "1" ? `/employees/${String(form.get("userId") ?? "")}` : "/documents";
  const next = safeDocumentReturnTo(form.get("returnTo")) ?? fallback;
  return NextResponse.redirect(new URL(next, request.url), 303);
}
