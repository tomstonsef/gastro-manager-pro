"use server";

import { redirect } from "next/navigation";
import type { DocumentCategory } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { canSetRestrictedDocuments } from "@/lib/document-access";
import { parseDateOnly } from "@/lib/employee-input";
import { OpsError, updateDocument } from "@/lib/ops";
import { DOCUMENT_LABELS, restrictedFlagFromForm } from "@/lib/ops-rules";

export async function updateDocumentAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const category = String(form.get("category") ?? "OTHER");
  if (!(category in DOCUMENT_LABELS)) redirect("/documents?error=Kategorija%20nije%20ispravna.");
  const id = String(form.get("id") ?? "");
  try {
    await updateDocument(actor, id, {
      title: String(form.get("title") ?? ""),
      category: category as DocumentCategory,
      expiresOn: parseDateOnly(String(form.get("expiresOn") ?? "")),
      issueDate: parseDateOnly(String(form.get("issueDate") ?? "")),
      supplierId: String(form.get("supplierId") ?? ""),
      documentNumber: String(form.get("documentNumber") ?? ""),
      notes: String(form.get("notes") ?? ""),
      ...(canSetRestrictedDocuments(actor.role)
        ? { restrictedToOwnerManager: restrictedFlagFromForm(form.getAll("restrictedToOwnerManager")) }
        : {}),
    });
  } catch (error) {
    if (error instanceof OpsError) redirect(`/documents/${id}?error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  redirect(`/documents/${id}`);
}
