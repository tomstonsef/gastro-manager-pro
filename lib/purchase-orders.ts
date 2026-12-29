import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { explodeRecipeIngredients, foldKey } from "@/lib/food-cost-rules";
import { loadRecipeGraph } from "@/lib/food-cost";
import { loadForecastBoard } from "@/lib/forecast";
import { addIsoDays, zagrebDay } from "@/lib/ops-rules";
import { canApproveGoodsReceipt, canManageInventory } from "@/lib/permissions";
import { decimal, loadParMap, loadPhase2Settings, locationScope, Phase2Error } from "@/lib/phase2";
import { isoDate, utcDate } from "@/lib/phase2-rules";
import { prisma } from "@/lib/prisma";
import {
  canTransitionOrder,
  lineNet,
  suggestedOrderQty,
  type OrderSuggestion,
  type PurchaseOrderStatusName,
} from "@/lib/purchase-order-rules";

function assertWriter(actor: CurrentUser) {
  if (!canManageInventory(actor.role)) throw new Phase2Error("Narudžbe rade vlasnik, administrator i voditelj.");
}

export async function loadOrderSuggestions(actor: CurrentUser, locationId?: string | null): Promise<{
  horizonDays: number;
  suggestions: OrderSuggestion[];
  locations: { id: string; name: string }[];
}> {
  assertWriter(actor);
  const settings = await loadPhase2Settings(actor.companyId);
  const today = zagrebDay(new Date());
  const horizonTo = addIsoDays(today, settings.orderHorizonDays - 1);
  const scopedLocation = locationId?.trim() || null;
  const items = await prisma.inventoryItem.findMany({
    where: {
      companyId: actor.companyId,
      isActive: true,
      ...(scopedLocation ? { locationId: scopedLocation } : locationScope(actor)),
    },
    include: { location: { select: { name: true } }, supplier: { select: { id: true, name: true } } },
    orderBy: { name: "asc" },
  });
  const parMap = await loadParMap(actor.companyId);
  const forecastUse = await forecastIngredientUse(actor, today, horizonTo, scopedLocation);
  const suggestions: OrderSuggestion[] = [];
  for (const item of items) {
    const onHand = decimal(item.quantity);
    const minQuantity = decimal(item.minQuantity);
    const parQuantity = parMap.get(item.id) ?? null;
    const use = forecastUse.get(`${item.locationId}|${foldKey(item.name)}`) ?? 0;
    const suggested = suggestedOrderQty({ onHand, minQuantity, parQuantity, forecastUse: use });
    if (suggested.qty <= 0) continue;
    const unitPriceNet = item.lastUnitPriceCents ? item.lastUnitPriceCents / 100 : 0;
    suggestions.push({
      locationId: item.locationId,
      locationName: item.location.name,
      supplierId: item.supplier?.id ?? null,
      supplierName: item.supplier?.name ?? "Bez dobavljača",
      inventoryItemId: item.id,
      name: item.name,
      unit: item.unit,
      onHand,
      minQuantity,
      parQuantity: parQuantity ?? minQuantity,
      forecastUse: use,
      suggestedQty: suggested.qty,
      unitPriceNet,
      lineNet: lineNet(suggested.qty, unitPriceNet),
      reason: suggested.reason,
    });
  }
  const locations = await prisma.location.findMany({
    where: { companyId: actor.companyId, isActive: true, ...(actor.managesAllLocations ? {} : { id: { in: actor.locationIds } }) },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  return { horizonDays: settings.orderHorizonDays, suggestions, locations };
}

async function forecastIngredientUse(actor: CurrentUser, from: string, to: string, locationId: string | null): Promise<Map<string, number>> {
  const used = new Map<string, number>();
  try {
    const forecast = await loadForecastBoard(actor, { from, to, locationId });
    const sales = await prisma.remarisItemSale.findMany({
      where: {
        companyId: actor.companyId,
        date: { gte: utcDate(addIsoDays(from, -28)), lte: utcDate(addIsoDays(from, -1)) },
        ...(locationId ? { locationId } : locationScope(actor)),
      },
      select: { articleKey: true, articleCode: true, quantity: true, netAmount: true, locationId: true },
    });
    const maps = await prisma.remarisArticleMap.findMany({ where: { companyId: actor.companyId } });
    const mapByKey = new Map(maps.map((row) => [row.articleKey, row]));
    const mapByCode = new Map(maps.filter((row) => row.articleCode).map((row) => [row.articleCode, row]));
    const graph = await loadRecipeGraph(actor.companyId);
    const salesNet = sales.reduce((sum, row) => sum + decimal(row.netAmount), 0);
    const forecastNet = forecast.points.reduce((sum, point) => sum + point.forecastNet, 0);
    const scale = salesNet > 0 ? forecastNet / salesNet : 0;
    if (scale <= 0) return used;
    for (const sale of sales) {
      const mapped = mapByCode.get(sale.articleCode) ?? mapByKey.get(sale.articleKey);
      if (!mapped?.recipeId) continue;
      const exploded = explodeRecipeIngredients(mapped.recipeId, graph.recipeMap, decimal(sale.quantity) * scale);
      for (const [ingredientId, qty] of exploded) {
        const ingredient = graph.ingredientMap.get(ingredientId);
        if (!ingredient) continue;
        const key = `${sale.locationId ?? locationId ?? ""}|${foldKey(ingredient.name)}`;
        used.set(key, (used.get(key) ?? 0) + qty);
      }
    }
  } catch {
    return used;
  }
  return used;
}

export async function listPurchaseOrders(actor: CurrentUser) {
  assertWriter(actor);
  return prisma.purchaseOrder.findMany({
    where: { companyId: actor.companyId, ...locationScope(actor) },
    include: { location: { select: { name: true } }, lines: { orderBy: { sortOrder: "asc" } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

export async function getPurchaseOrder(actor: CurrentUser, id: string) {
  assertWriter(actor);
  const order = await prisma.purchaseOrder.findFirst({
    where: { id, companyId: actor.companyId },
    include: { location: { select: { name: true } }, lines: { orderBy: { sortOrder: "asc" } }, supplier: { select: { name: true, email: true, phone: true } } },
  });
  if (!order) throw new Phase2Error("Narudžba nije pronađena.");
  if (!actor.managesAllLocations && !actor.locationIds.includes(order.locationId)) throw new Phase2Error("Lokacija nije u vašem opsegu.");
  return order;
}

export async function createDraftOrdersFromSuggestions(actor: CurrentUser, locationId?: string | null) {
  assertWriter(actor);
  const { suggestions } = await loadOrderSuggestions(actor, locationId);
  const groups = new Map<string, OrderSuggestion[]>();
  for (const row of suggestions) {
    const key = `${row.locationId}|${row.supplierId ?? "none"}`;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  const created: string[] = [];
  const today = zagrebDay(new Date()).replaceAll("-", "");
  let seq = await prisma.purchaseOrder.count({ where: { companyId: actor.companyId } });
  for (const rows of groups.values()) {
    const first = rows[0]!;
    seq += 1;
    const orderNumber = `PO-${today}-${String(seq).padStart(3, "0")}`;
    const totalNet = rows.reduce((sum, row) => sum + row.lineNet, 0);
    const order = await prisma.purchaseOrder.create({
      data: {
        companyId: actor.companyId,
        locationId: first.locationId,
        supplierId: first.supplierId,
        supplierName: first.supplierName,
        orderNumber,
        status: "DRAFT",
        totalNet: totalNet.toFixed(2),
        createdById: actor.id,
        updatedAt: new Date(),
        lines: {
          create: rows.map((row, index) => ({
            inventoryItemId: row.inventoryItemId,
            name: row.name,
            unit: row.unit,
            quantity: row.suggestedQty.toFixed(3),
            unitPriceNet: row.unitPriceNet.toFixed(4),
            lineNet: row.lineNet.toFixed(2),
            reason: row.reason,
            sortOrder: index,
          })),
        },
      },
    });
    created.push(order.id);
    await writeAudit(actor, "PO_DRAFT", "PurchaseOrder", order.id, `Nacrt narudžbe ${orderNumber}.`);
  }
  return created;
}

export async function transitionPurchaseOrder(actor: CurrentUser, id: string, next: PurchaseOrderStatusName) {
  assertWriter(actor);
  const order = await getPurchaseOrder(actor, id);
  const current = order.status as PurchaseOrderStatusName;
  if (!canTransitionOrder(current, next)) throw new Phase2Error("Taj prijelaz statusa nije dopušten.");
  if ((next === "APPROVED" || next === "MANUALLY_SENT") && !canApproveGoodsReceipt(actor.role)) {
    throw new Phase2Error("Odobrenje i ručno slanje rade vlasnik, administrator i voditelj.");
  }
  if (next === "MANUALLY_SENT" && current !== "APPROVED") {
    throw new Phase2Error("Ručno slanje je moguće tek nakon odobrenja. Sustav nikad ne šalje narudžbu dobavljaču sam.");
  }
  await prisma.purchaseOrder.update({
    where: { id: order.id },
    data: {
      status: next,
      updatedAt: new Date(),
      ...(next === "APPROVED" ? { approvedById: actor.id, approvedAt: new Date() } : {}),
      ...(next === "MANUALLY_SENT" ? { manualSentById: actor.id, manualSentAt: new Date() } : {}),
    },
  });
  await writeAudit(actor, "PO_STATUS", "PurchaseOrder", order.id, `Narudžba ${order.orderNumber}: ${next}.`);
}

export function serializeOrder(order: Awaited<ReturnType<typeof getPurchaseOrder>>) {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    supplierName: order.supplierName,
    locationName: order.location.name,
    totalNet: decimal(order.totalNet),
    notes: order.notes,
    neededBy: order.neededBy ? isoDate(order.neededBy) : null,
    approvedAt: order.approvedAt?.toISOString() ?? null,
    manualSentAt: order.manualSentAt?.toISOString() ?? null,
    supplierEmail: order.supplier?.email ?? null,
    supplierPhone: order.supplier?.phone ?? null,
    lines: order.lines.map((line) => ({
      name: line.name,
      unit: line.unit,
      quantity: decimal(line.quantity),
      unitPriceNet: decimal(line.unitPriceNet),
      lineNet: decimal(line.lineNet),
      reason: line.reason,
    })),
  };
}
