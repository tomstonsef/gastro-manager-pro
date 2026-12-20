"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import {
  cancelLeaveRequest,
  createLeaveRequest,
  decideLeaveRequest,
  LeaveError,
  saveLeaveBalance,
} from "@/lib/leave";
import {
  isAllowedLeaveFile,
  parseEntitlementDays,
  resolvedLeaveMime,
  sanitizeLeaveFileName,
} from "@/lib/leave-rules";
import { canManageLeave } from "@/lib/permissions";
import { deleteDocumentBytes, StorageError, storageConfigured, uploadDocumentBytes } from "@/lib/storage";

function fail(error: unknown): never {
  if (error instanceof LeaveError) redirect(`/leave?error=${encodeURIComponent(error.message)}`);
  throw error;
}

export async function createLeaveAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const file = form.get("file");
  let stored: { fileName: string; storagePath: string; mimeType: string; sizeBytes: number } | null = null;
  if (file instanceof File && file.size > 0) {
    if (!storageConfigured()) redirect(`/leave?error=${encodeURIComponent("Arhiva datoteka još nije povezana.")}`);
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!isAllowedLeaveFile(file.type, bytes.length, file.name)) {
      redirect(`/leave?error=${encodeURIComponent("Dozvoljeni su PDF, JPG, PNG i WEBP do 4 MB.")}`);
    }
    const mimeType = resolvedLeaveMime(file.type, file.name);
    const safeName = sanitizeLeaveFileName(file.name);
    const storagePath = `${actor.companyId}/leave/${actor.id}/${Date.now()}/${safeName}`;
    try {
      await uploadDocumentBytes(storagePath, bytes, mimeType);
    } catch (error) {
      const message = error instanceof StorageError ? error.message : "Spremanje datoteke nije uspjelo.";
      redirect(`/leave?error=${encodeURIComponent(message)}`);
    }
    stored = { fileName: safeName, storagePath, mimeType, sizeBytes: bytes.length };
  }
  try {
    await createLeaveRequest(actor, {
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
  } catch (error) {
    if (stored) await deleteDocumentBytes(stored.storagePath);
    fail(error);
  }
  redirect("/leave?saved=1");
}

export async function decideLeaveAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  if (!canManageLeave(actor.role)) redirect("/leave?error=Nemate%20ovlast");
  try {
    await decideLeaveRequest(actor, String(form.get("id") ?? ""), form.get("approve") === "1", String(form.get("decisionNote") ?? ""));
  } catch (error) {
    fail(error);
  }
  redirect("/leave?saved=1");
}

export async function cancelLeaveAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  try {
    await cancelLeaveRequest(actor, String(form.get("id") ?? ""));
  } catch (error) {
    fail(error);
  }
  redirect("/leave?saved=1");
}

export async function saveLeaveBalanceAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const entitlementDays = parseEntitlementDays(form.get("entitlementDays"));
  const carryoverDays = parseEntitlementDays(form.get("carryoverDays"));
  const year = Number(form.get("year"));
  try {
    if (entitlementDays === null || carryoverDays === null || !Number.isInteger(year)) {
      throw new LeaveError("Stanje godišnjeg nije ispravno.");
    }
    await saveLeaveBalance(actor, {
      userId: String(form.get("userId") ?? ""),
      year,
      entitlementDays,
      carryoverDays,
    });
  } catch (error) {
    fail(error);
  }
  redirect("/leave?saved=1");
}
