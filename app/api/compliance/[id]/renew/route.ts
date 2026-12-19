import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { renewCompliance } from "@/lib/compliance";
import { CERTIFICATE_TYPE_ERROR, isAllowedCertificate, resolvedCertificateMime } from "@/lib/compliance-rules";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canManageCompliance } from "@/lib/permissions";
import { deleteDocumentBytes, StorageError, storageConfigured, STORAGE_MISSING_MESSAGE, uploadDocumentBytes } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
  if (!canManageCompliance(actor.role)) {
    return NextResponse.json({ error: "Nemate ovlast za obnovu atesta." }, { status: 403, headers: NO_STORE });
  }
  const { id } = await context.params;
  const form = await request.formData();
  const file = form.get("file");
  const hasFile = file instanceof File && file.size > 0;
  if (hasFile && !storageConfigured()) return NextResponse.json({ error: STORAGE_MISSING_MESSAGE }, { status: 503, headers: NO_STORE });
  let stored: { fileName: string; storagePath: string; mimeType: string; sizeBytes: number } | null = null;
  if (hasFile && file instanceof File) {
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!isAllowedCertificate(file.type, bytes.length, file.name)) {
      return NextResponse.json({ error: CERTIFICATE_TYPE_ERROR }, { status: 400, headers: NO_STORE });
    }
    const mimeType = resolvedCertificateMime(file.type, file.name);
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "atest";
    const storagePath = `${actor.companyId}/compliance/${id}/${randomUUID()}-${safeName}`;
    try {
      await uploadDocumentBytes(storagePath, bytes, mimeType);
    } catch (error) {
      const message = error instanceof StorageError ? error.message : "Spremanje datoteke nije uspjelo.";
      return NextResponse.json({ error: message }, { status: 502, headers: NO_STORE });
    }
    stored = { fileName: safeName, storagePath, mimeType, sizeBytes: bytes.length };
  }
  try {
    const { updated, previousPath } = await renewCompliance(actor, {
      id,
      lastInspectionDate: String(form.get("lastInspectionDate") ?? ""),
      validityMonths: String(form.get("validityMonths") ?? ""),
      notes: String(form.get("notes") ?? ""),
      fileName: stored?.fileName ?? null,
      storagePath: stored?.storagePath ?? null,
      mimeType: stored?.mimeType ?? null,
      sizeBytes: stored?.sizeBytes ?? null,
    });
    if (stored && previousPath && previousPath !== stored.storagePath) await deleteDocumentBytes(previousPath);
    return NextResponse.json({ id: updated.id }, { headers: NO_STORE });
  } catch (error) {
    if (stored) await deleteDocumentBytes(stored.storagePath);
    return moduleFailure("compliance-renew", error);
  }
}
