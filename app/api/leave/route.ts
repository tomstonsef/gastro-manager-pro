import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createLeaveRequest, listLeaveRequests } from "@/lib/leave";
import {
  LEAVE_FILE_TYPE_ERROR,
  isAllowedLeaveFile,
  resolvedLeaveMime,
  sanitizeLeaveFileName,
} from "@/lib/leave-rules";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { deleteDocumentBytes, StorageError, storageConfigured, STORAGE_MISSING_MESSAGE, uploadDocumentBytes } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401, headers: NO_STORE });
    const locationId = new URL(request.url).searchParams.get("locationId") || undefined;
    const requests = await listLeaveRequests(actor, locationId);
    return NextResponse.json({ requests }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("leave", error);
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401, headers: NO_STORE });
  const form = await request.formData();
  const file = form.get("file");
  const hasFile = file instanceof File && file.size > 0;
  if (hasFile && !storageConfigured()) return NextResponse.json({ error: STORAGE_MISSING_MESSAGE }, { status: 503, headers: NO_STORE });
  let stored: { fileName: string; storagePath: string; mimeType: string; sizeBytes: number } | null = null;
  const id = randomUUID();
  if (hasFile && file instanceof File) {
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!isAllowedLeaveFile(file.type, bytes.length, file.name)) {
      return NextResponse.json({ error: LEAVE_FILE_TYPE_ERROR }, { status: 400, headers: NO_STORE });
    }
    const mimeType = resolvedLeaveMime(file.type, file.name);
    const safeName = sanitizeLeaveFileName(file.name);
    const storagePath = `${actor.companyId}/leave/${actor.id}/${id}/${safeName}`;
    try {
      await uploadDocumentBytes(storagePath, bytes, mimeType);
    } catch (error) {
      const message = error instanceof StorageError ? error.message : "Spremanje datoteke nije uspjelo.";
      return NextResponse.json({ error: message }, { status: 502, headers: NO_STORE });
    }
    stored = { fileName: safeName, storagePath, mimeType, sizeBytes: bytes.length };
  }
  try {
    const saved = await createLeaveRequest(actor, {
      locationId: String(form.get("locationId") ?? ""),
      type: String(form.get("type") ?? ""),
      startDate: String(form.get("startDate") ?? ""),
      endDate: String(form.get("endDate") ?? ""),
      note: String(form.get("note") ?? ""),
      fileName: stored?.fileName ?? null,
      storagePath: stored?.storagePath ?? null,
      mimeType: stored?.mimeType ?? null,
      sizeBytes: stored?.sizeBytes ?? null,
    });
    return NextResponse.json({ id: saved.id }, { status: 201, headers: NO_STORE });
  } catch (error) {
    if (stored) await deleteDocumentBytes(stored.storagePath);
    return moduleFailure("leave", error);
  }
}
