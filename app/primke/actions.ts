"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { parseDateOnly } from "@/lib/employee-input";
import { UNITS } from "@/lib/inventory-rules";
import {
  approveReceipt,
  bookReceipt,
  PrimkeError,
  rejectReceipt,
  saveReceipt,
  submitReceipt,
} from "@/lib/primke";
import {
  canCreateGoodsReceipt,
  normalizeCategory,
  parseMoney,
  parseReceiptQuantity,
  parseVatRate,
  type ReceiptLineDraft,
} from "@/lib/primke-rules";

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

function readLines(form: FormData): ReceiptLineDraft[] {
  const names = form.getAll("itemName").map((value) => String(value));
  const lines: ReceiptLineDraft[] = [];
  for (let index = 0; index < names.length; index += 1) {
    const itemName = names[index]?.trim() ?? "";
    const inventoryItemId = String(form.getAll("inventoryItemId")[index] ?? "").trim();
    const category = normalizeCategory(String(form.getAll("category")[index] ?? "")) ?? "";
    const quantity = parseReceiptQuantity(String(form.getAll("quantity")[index] ?? ""));
    const unit = String(form.getAll("unit")[index] ?? "");
    const unitPrice = parseMoney(String(form.getAll("unitPrice")[index] ?? ""));
    const vatRate = parseVatRate(String(form.getAll("vatRate")[index] ?? "25"));
    if (!itemName && !inventoryItemId && !String(form.getAll("quantity")[index] ?? "").trim()) continue;
    if (itemName.length < 2) throw new PrimkeError("Naziv artikla mora imati barem 2 znaka.");
    if (quantity === null) throw new PrimkeError("Količina stavke nije ispravna.");
    if (!UNITS.includes(unit as (typeof UNITS)[number])) throw new PrimkeError("Jedinica mjere nije ispravna.");
    if (unitPrice === null) throw new PrimkeError("Cijena bez PDV-a nije ispravna.");
    if (vatRate === null) throw new PrimkeError("PDV stopa mora biti 25, 13, 5 ili 0.");
    lines.push({ itemName, inventoryItemId, category, quantity, unit, unitPrice, vatRate });
  }
  return lines;
}

export async function saveReceiptAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const id = String(form.get("id") ?? "").trim();
  const path = id ? `/primke/${id}` : "/primke/new";
  if (!canCreateGoodsReceipt(actor.role)) fail(path, "Nemate ovlast za unos primke.");
  const receiptDate = String(form.get("receiptDate") ?? "");
  if (!parseDateOnly(receiptDate)) fail(path, "Datum primke nije ispravan.");
  const invoiceDate = String(form.get("invoiceDate") ?? "").trim();
  if (invoiceDate && !parseDateOnly(invoiceDate)) fail(path, "Datum računa nije ispravan.");
  try {
    const savedId = await saveReceipt(actor, {
      id: id || undefined,
      locationId: String(form.get("locationId") ?? ""),
      supplierId: String(form.get("supplierId") ?? ""),
      supplierName: String(form.get("supplierName") ?? "").trim(),
      receiptDate,
      invoiceNumber: String(form.get("invoiceNumber") ?? "").trim(),
      invoiceDate,
      notes: String(form.get("notes") ?? "").trim(),
      documentId: String(form.get("documentId") ?? "").trim(),
      submit: form.get("intent") === "submit",
      lines: readLines(form),
    });
    redirect(`/primke/${savedId}`);
  } catch (error) {
    if (error instanceof PrimkeError) fail(path, error.message);
    throw error;
  }
}

export async function submitReceiptAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const id = String(form.get("id") ?? "");
  try {
    await submitReceipt(actor, id);
  } catch (error) {
    if (error instanceof PrimkeError) fail(`/primke/${id}`, error.message);
    throw error;
  }
  redirect(`/primke/${id}`);
}

export async function approveReceiptAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const id = String(form.get("id") ?? "");
  try {
    await approveReceipt(actor, id);
  } catch (error) {
    if (error instanceof PrimkeError) fail(`/primke/${id}`, error.message);
    throw error;
  }
  redirect(`/primke/${id}`);
}

export async function rejectReceiptAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const id = String(form.get("id") ?? "");
  try {
    await rejectReceipt(actor, id, String(form.get("rejectionReason") ?? ""));
  } catch (error) {
    if (error instanceof PrimkeError) fail(`/primke/${id}`, error.message);
    throw error;
  }
  redirect(`/primke/${id}`);
}

export async function bookReceiptAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const id = String(form.get("id") ?? "");
  try {
    await bookReceipt(actor, id);
  } catch (error) {
    if (error instanceof PrimkeError) fail(`/primke/${id}`, error.message);
    throw error;
  }
  redirect(`/primke/${id}`);
}
