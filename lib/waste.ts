import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { computeRecipeCost, foldKey } from "@/lib/food-cost-rules";
import { loadRecipeGraph } from "@/lib/food-cost";
import { addIsoDays, mondayOf } from "@/lib/ops-rules";
import { canLogHaccp, canManageInventory } from "@/lib/permissions";
import { decimal, locationScope, Phase2Error } from "@/lib/phase2";
import { isoDate, utcDate } from "@/lib/phase2-rules";
import { prisma } from "@/lib/prisma";
import {
  parseWasteKind,
  parseWasteQty,
  parseWasteReason,
  wasteNetCost,
  weeklyWasteTotals,
  WASTE_REASON_LABELS,
  type WasteReasonName,
} from "@/lib/waste-rules";

function assertLogger(actor: CurrentUser) {
  if (!canLogHaccp(actor.role)) throw new Phase2Error("Nemate ovlast za unos otpada.");
}

export async function loadWasteBoard(actor: CurrentUser, input: { week: string; locationId?: string | null }) {
  assertLogger(actor);
  const week = mondayOf(input.week);
  const to = addIsoDays(week, 6);
  const locationId = input.locationId?.trim() || null;
  const entries = await prisma.wasteEntry.findMany({
    where: {
      companyId: actor.companyId,
      occurredOn: { gte: utcDate(week), lte: utcDate(to) },
      ...(locationId ? { locationId } : locationScope(actor)),
    },
    include: { location: { select: { name: true } }, createdBy: { select: { fullName: true } } },
    orderBy: [{ occurredOn: "desc" }, { createdAt: "desc" }],
  });
  const [locations, ingredients, recipes, items] = await Promise.all([
    prisma.location.findMany({
      where: { companyId: actor.companyId, isActive: true, ...(actor.managesAllLocations ? {} : { id: { in: actor.locationIds } }) },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.foodIngredient.findMany({ where: { companyId: actor.companyId, isActive: true }, select: { id: true, name: true, unit: true, currentNetPrice: true }, orderBy: { name: "asc" } }),
    prisma.recipe.findMany({ where: { companyId: actor.companyId, isActive: true, kind: "DISH" }, select: { id: true, name: true, yieldUnit: true }, orderBy: { name: "asc" } }),
    prisma.inventoryItem.findMany({
      where: { companyId: actor.companyId, isActive: true, ...(actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds } }) },
      select: { id: true, name: true, unit: true, locationId: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const mapped = entries.map((entry) => ({
    id: entry.id,
    occurredOn: isoDate(entry.occurredOn),
    locationName: entry.location.name,
    itemKind: entry.itemKind,
    name: entry.name,
    quantity: decimal(entry.quantity),
    unit: entry.unit,
    reason: entry.reason as WasteReasonName,
    reasonLabel: WASTE_REASON_LABELS[entry.reason as WasteReasonName],
    netCost: decimal(entry.netCost),
    note: entry.note,
    author: entry.createdBy?.fullName ?? "—",
  }));
  return {
    week,
    to,
    locationId,
    locations,
    ingredients: ingredients.map((item) => ({ ...item, currentNetPrice: decimal(item.currentNetPrice) })),
    recipes,
    items,
    entries: mapped,
    totals: weeklyWasteTotals(mapped.map((entry) => ({ occurredOn: entry.occurredOn, netCost: entry.netCost, reason: entry.reason }))),
    canDelete: canManageInventory(actor.role),
  };
}

export async function saveWasteEntry(actor: CurrentUser, input: Record<string, unknown>) {
  assertLogger(actor);
  const locationId = String(input.locationId ?? "").trim();
  const occurredOn = String(input.occurredOn ?? "").trim();
  const kind = parseWasteKind(input.itemKind);
  const reason = parseWasteReason(input.reason);
  const quantity = parseWasteQty(input.quantity);
  if (!locationId || !/^\d{4}-\d{2}-\d{2}$/.test(occurredOn) || !kind || !reason || quantity === null) {
    throw new Phase2Error("Lokacija, datum, vrsta, količina i razlog su obavezni.");
  }
  if (!actor.managesAllLocations && actor.locationIds.length > 0 && !actor.locationIds.includes(locationId)) {
    throw new Phase2Error("Lokacija nije u vašem opsegu.");
  }
  const location = await prisma.location.findFirst({ where: { id: locationId, companyId: actor.companyId } });
  if (!location) throw new Phase2Error("Lokacija nije pronađena.");

  let name = String(input.name ?? "").trim();
  let unit = String(input.unit ?? "").trim() || "kom";
  let unitNet = 0;
  let ingredientId: string | null = null;
  let recipeId: string | null = null;
  let inventoryItemId = String(input.inventoryItemId ?? "").trim() || null;

  if (kind === "INGREDIENT") {
    ingredientId = String(input.ingredientId ?? "").trim() || null;
    const ingredient = ingredientId
      ? await prisma.foodIngredient.findFirst({ where: { id: ingredientId, companyId: actor.companyId } })
      : null;
    if (ingredient) {
      name = ingredient.name;
      unit = ingredient.unit;
      unitNet = decimal(ingredient.currentNetPrice);
    }
  } else {
    recipeId = String(input.recipeId ?? "").trim() || null;
    if (recipeId) {
      const graph = await loadRecipeGraph(actor.companyId);
      const recipe = graph.recipeMap.get(recipeId);
      if (recipe) {
        name = recipe.name;
        unit = "porcija";
        unitNet = computeRecipeCost(recipeId, graph.recipeMap, graph.ingredientMap, 30).portionCost;
      }
    }
  }
  if (name.length < 2) throw new Phase2Error("Odaberite namirnicu ili jelo.");

  if (!inventoryItemId) {
    const match = await prisma.inventoryItem.findFirst({
      where: { companyId: actor.companyId, locationId, name: { equals: name, mode: "insensitive" } },
    });
    inventoryItemId = match?.id ?? null;
    if (match && unitNet === 0 && match.lastUnitPriceCents) unitNet = match.lastUnitPriceCents / 100;
  }

  const netCost = wasteNetCost(quantity, unitNet);
  const created = await prisma.wasteEntry.create({
    data: {
      companyId: actor.companyId,
      locationId,
      occurredOn: utcDate(occurredOn),
      itemKind: kind,
      ingredientId,
      recipeId,
      inventoryItemId,
      name,
      quantity: quantity.toFixed(3),
      unit,
      reason,
      netCost: netCost.toFixed(2),
      note: String(input.note ?? "").trim() || null,
      createdById: actor.id,
      updatedAt: new Date(),
    },
  });

  if (inventoryItemId && canManageInventory(actor.role)) {
    const item = await prisma.inventoryItem.findFirst({ where: { id: inventoryItemId, companyId: actor.companyId } });
    if (item && foldKey(item.unit) === foldKey(unit)) {
      const next = Number(item.quantity) - quantity;
      if (next >= 0) {
        await prisma.$transaction([
          prisma.inventoryItem.update({ where: { id: item.id }, data: { quantity: next.toFixed(3) } }),
          prisma.stockMovement.create({
            data: {
              companyId: actor.companyId,
              itemId: item.id,
              locationId,
              createdById: actor.id,
              kind: "WASTE",
              quantity: quantity.toFixed(3),
              note: `Otpad: ${WASTE_REASON_LABELS[reason]}`,
              reference: created.id,
            },
          }),
        ]);
      }
    }
  }

  await writeAudit(actor, "WASTE_CREATE", "WasteEntry", created.id, `Otpad ${name} ${quantity} ${unit}.`);
  return created.id;
}

export async function deleteWasteEntry(actor: CurrentUser, id: string) {
  if (!canManageInventory(actor.role)) throw new Phase2Error("Brisanje otpada rade vlasnik, administrator i voditelj.");
  const entry = await prisma.wasteEntry.findFirst({ where: { id, companyId: actor.companyId } });
  if (!entry) throw new Phase2Error("Zapis nije pronađen.");
  await prisma.wasteEntry.delete({ where: { id: entry.id } });
  await writeAudit(actor, "WASTE_DELETE", "WasteEntry", entry.id, `Obrisan otpad ${entry.name}.`);
}

export async function wasteNetForRange(companyId: string, from: string, to: string, locationId: string | null): Promise<number> {
  const rows = await prisma.wasteEntry.findMany({
    where: {
      companyId,
      occurredOn: { gte: utcDate(from), lte: utcDate(to) },
      ...(locationId ? { locationId } : {}),
    },
    select: { netCost: true },
  });
  return Math.round(rows.reduce((sum, row) => sum + decimal(row.netCost), 0) * 100) / 100;
}
