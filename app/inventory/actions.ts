"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { eurosToCents } from "@/lib/money";
import {
  createStocktake,
  finalizeStocktake,
  InventoryError,
  recordMovement,
  saveItem,
  saveStocktakeCounts,
  saveSupplier,
} from "@/lib/inventory";
import { isOib, MOVEMENT_KINDS, parseQuantity, parseSignedQuantity, UNITS, type MovementKindName } from "@/lib/inventory-rules";

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

export async function saveSupplierAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const name = String(form.get("name") ?? "").trim();
  const oib = String(form.get("oib") ?? "").trim();
  const email = String(form.get("email") ?? "").trim();
  if (name.length < 2) fail("/inventory/suppliers", "Naziv dobavljača mora imati barem 2 znaka.");
  if (!isOib(oib)) fail("/inventory/suppliers", "OIB mora imati 11 znamenki.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("/inventory/suppliers", "E-mail nije ispravan.");
  try {
    await saveSupplier(actor, {
      id: String(form.get("id") ?? "").trim() || undefined,
      name,
      oib,
      contactName: String(form.get("contactName") ?? "").trim(),
      phone: String(form.get("phone") ?? "").trim(),
      email,
      notes: String(form.get("notes") ?? "").trim(),
      isActive: form.get("isActive") === "on" || !form.get("id"),
    });
  } catch (error) {
    if (error instanceof InventoryError) fail("/inventory/suppliers", error.message);
    throw error;
  }
  redirect("/inventory/suppliers");
}

export async function saveItemAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const name = String(form.get("name") ?? "").trim();
  const category = String(form.get("category") ?? "").trim();
  const unit = String(form.get("unit") ?? "");
  const min = parseQuantity(String(form.get("minQuantity") ?? "0"));
  if (name.length < 2 || category.length < 2) fail("/inventory", "Naziv i kategorija moraju imati barem 2 znaka.");
  if (!UNITS.includes(unit as (typeof UNITS)[number]) || min === null) fail("/inventory", "Jedinica ili minimalna zaliha nisu ispravne.");
  let price: number | null = null;
  const priceRaw = String(form.get("price") ?? "").trim();
  if (priceRaw) {
    try {
      price = eurosToCents(priceRaw);
    } catch {
      fail("/inventory", "Nabavna cijena nije ispravna.");
    }
  }
  try {
    await saveItem(actor, {
      id: String(form.get("id") ?? "").trim() || undefined,
      name,
      sku: String(form.get("sku") ?? "").trim(),
      category,
      unit,
      minQuantity: min,
      lastUnitPriceCents: price,
      supplierId: String(form.get("supplierId") ?? ""),
      locationId: String(form.get("locationId") ?? ""),
      isActive: form.get("isActive") === "on" || !form.get("id"),
      parQuantity: String(form.get("parQuantity") ?? "").trim() ? parseQuantity(String(form.get("parQuantity") ?? "")) : null,
    });
  } catch (error) {
    if (error instanceof InventoryError) fail("/inventory", error.message);
    throw error;
  }
  redirect("/inventory");
}

export async function movementAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const kind = String(form.get("kind") ?? "") as MovementKindName;
  if (!MOVEMENT_KINDS.includes(kind)) fail("/inventory/movements", "Vrsta prometa nije ispravna.");
  const raw = String(form.get("quantity") ?? "");
  const quantity = kind === "ADJUSTMENT" ? parseSignedQuantity(raw) : parseQuantity(raw);
  if (quantity === null) fail("/inventory/movements", "Količina nije ispravna.");
  let price: number | null = null;
  const priceRaw = String(form.get("price") ?? "").trim();
  if (kind === "IN" && priceRaw) {
    try {
      price = eurosToCents(priceRaw);
    } catch {
      fail("/inventory/movements", "Cijena nije ispravna.");
    }
  }
  try {
    await recordMovement(actor, {
      itemId: String(form.get("itemId") ?? ""),
      kind,
      quantity,
      supplierId: String(form.get("supplierId") ?? ""),
      unitPriceCents: price,
      reference: String(form.get("reference") ?? "").trim(),
      note: String(form.get("note") ?? "").trim(),
    });
  } catch (error) {
    if (error instanceof InventoryError) fail("/inventory/movements", error.message);
    throw error;
  }
  redirect("/inventory/movements");
}

export async function createStocktakeAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  try {
    const created = await createStocktake(actor, String(form.get("locationId") ?? ""));
    redirect(`/inventory/stocktakes/${created.id}`);
  } catch (error) {
    if (error instanceof InventoryError) fail("/inventory/stocktakes", error.message);
    throw error;
  }
}

export async function saveCountsAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const id = String(form.get("id") ?? "");
  const counts: Record<string, number> = {};
  for (const [key, value] of form.entries()) {
    if (!key.startsWith("count_") || typeof value !== "string") continue;
    const parsed = parseQuantity(value);
    if (parsed === null) fail(`/inventory/stocktakes/${id}`, "Prebrojana količina nije ispravna.");
    counts[key.slice(6)] = parsed;
  }
  try {
    await saveStocktakeCounts(actor, id, counts);
  } catch (error) {
    if (error instanceof InventoryError) fail(`/inventory/stocktakes/${id}`, error.message);
    throw error;
  }
  redirect(`/inventory/stocktakes/${id}`);
}

export async function finalizeStocktakeAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const id = String(form.get("id") ?? "");
  try {
    await finalizeStocktake(actor, id);
  } catch (error) {
    if (error instanceof InventoryError) fail(`/inventory/stocktakes/${id}`, error.message);
    throw error;
  }
  redirect(`/inventory/stocktakes/${id}`);
}
