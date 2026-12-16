"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { deleteFinanceEntry, FinanceError, markFinancePaid, saveFinanceEntry } from "@/lib/finance";
import { categoriesFor, type FinanceKindName } from "@/lib/finance-rules";
import { parseDateOnly } from "@/lib/employee-input";
import { eurosToCents } from "@/lib/money";

function back(month: string, message: string): never {
  const query = new URLSearchParams();
  if (month) query.set("month", month);
  query.set("error", message);
  redirect(`/finance?${query.toString()}`);
}

export async function saveFinanceAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const month = String(form.get("month") ?? "");
  const kind = String(form.get("kind") ?? "") as FinanceKindName;
  if (kind !== "INCOME" && kind !== "EXPENSE") back(month, "Vrsta unosa nije ispravna.");
  const category = String(form.get("category") ?? "");
  if (!categoriesFor(kind).includes(category)) back(month, "Kategorija ne odgovara vrsti unosa.");
  const occurredAt = parseDateOnly(String(form.get("occurredAt") ?? ""));
  if (!occurredAt) back(month, "Datum unosa nije ispravan.");
  let amountCents: number | null = null;
  try {
    amountCents = eurosToCents(String(form.get("amount") ?? ""));
  } catch {
    back(month, "Iznos nije ispravan.");
  }
  if (!amountCents || amountCents <= 0) back(month, "Iznos mora biti veći od nule.");
  const paymentStatus = String(form.get("paymentStatus") ?? "UNPAID") === "PAID" ? "PAID" : "UNPAID";
  try {
    await saveFinanceEntry(actor, {
      id: String(form.get("id") ?? "").trim() || undefined,
      kind,
      category,
      occurredAt,
      dueDate: parseDateOnly(String(form.get("dueDate") ?? "")),
      paymentStatus,
      amountCents,
      invoiceNumber: String(form.get("invoiceNumber") ?? ""),
      supplierId: String(form.get("supplierId") ?? ""),
      documentId: String(form.get("documentId") ?? ""),
      title: String(form.get("title") ?? ""),
      notes: String(form.get("notes") ?? ""),
      locationId: String(form.get("locationId") ?? ""),
    });
  } catch (error) {
    if (error instanceof FinanceError) back(month, error.message);
    throw error;
  }
  redirect(month ? `/finance?month=${month}` : "/finance");
}

export async function markPaidAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const month = String(form.get("month") ?? "");
  try {
    await markFinancePaid(actor, String(form.get("id") ?? ""));
  } catch (error) {
    if (error instanceof FinanceError) back(month, error.message);
    throw error;
  }
  redirect(month ? `/finance?month=${month}` : "/finance");
}

export async function deleteFinanceAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const month = String(form.get("month") ?? "");
  try {
    await deleteFinanceEntry(actor, String(form.get("id") ?? ""));
  } catch (error) {
    if (error instanceof FinanceError) back(month, error.message);
    throw error;
  }
  redirect(month ? `/finance?month=${month}` : "/finance");
}
