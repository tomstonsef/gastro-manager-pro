import "server-only";
import { Prisma, type MovementKind } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth";
import { canManageInventory } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { applyDelta, isLowStock, movementDelta, roundQty, stocktakeDelta, type MovementKindName } from "@/lib/inventory-rules";
import { loadParMap, saveParLevel } from "@/lib/phase2";

export class InventoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InventoryError";
  }
}

const qty = (value: Prisma.Decimal | number | string) => roundQty(Number(value));

function assertWriter(actor: CurrentUser) {
  if (!canManageInventory(actor.role)) throw new InventoryError("Nemate ovlast za izmjenu skladišta.");
}

function inScope(actor: CurrentUser, locationId: string) {
  if (!actor.managesAllLocations && !actor.locationIds.includes(locationId)) {
    throw new InventoryError("Lokacija nije u vašem opsegu.");
  }
}

async function ownLocation(actor: CurrentUser, locationId: string) {
  const location = await prisma.location.findFirst({
    where: { id: locationId, companyId: actor.companyId },
    select: { id: true, name: true },
  });
  if (!location) throw new InventoryError("Lokacija nije pronađena.");
  inScope(actor, location.id);
  return location;
}

export async function lowStockCount(actor: CurrentUser) {
  const items = await prisma.inventoryItem.findMany({
    where: {
      companyId: actor.companyId,
      isActive: true,
      ...(actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds } }),
    },
    select: { quantity: true, minQuantity: true },
  });
  return items.filter((item) => isLowStock(qty(item.quantity), qty(item.minQuantity))).length;
}

export async function listItems(actor: CurrentUser, filter: { q?: string; category?: string; low?: boolean; locationId?: string }) {
  const items = await prisma.inventoryItem.findMany({
    where: {
      companyId: actor.companyId,
      ...(actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds } }),
      ...(filter.locationId ? { locationId: filter.locationId } : {}),
      ...(filter.category ? { category: filter.category } : {}),
      ...(filter.q ? { OR: [{ name: { contains: filter.q, mode: "insensitive" } }, { sku: { contains: filter.q, mode: "insensitive" } }] } : {}),
    },
    include: { location: { select: { name: true } }, supplier: { select: { name: true } } },
    orderBy: { name: "asc" },
  });
  const parMap = await loadParMap(actor.companyId);
  const mapped = items.map((item) => ({
    ...item,
    quantityNumber: qty(item.quantity),
    minNumber: qty(item.minQuantity),
    parNumber: parMap.get(item.id) ?? null,
    low: isLowStock(qty(item.quantity), qty(item.minQuantity)),
  }));
  return filter.low ? mapped.filter((item) => item.low) : mapped;
}

export async function listCategories(actor: CurrentUser) {
  const rows = await prisma.inventoryItem.findMany({
    where: { companyId: actor.companyId, ...(actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds } }) },
    select: { category: true },
    distinct: ["category"],
    orderBy: { category: "asc" },
  });
  return rows.map((row) => row.category);
}

export async function saveItem(actor: CurrentUser, input: {
  id?: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  minQuantity: number;
  lastUnitPriceCents: number | null;
  supplierId: string;
  locationId: string;
  isActive: boolean;
  parQuantity?: number | null;
}) {
  assertWriter(actor);
  await ownLocation(actor, input.locationId);
  if (input.supplierId) {
    const supplier = await prisma.supplier.findFirst({ where: { id: input.supplierId, companyId: actor.companyId, isActive: true } });
    if (!supplier) throw new InventoryError("Dobavljač nije pronađen.");
  }
  const data = {
    name: input.name,
    sku: input.sku || null,
    category: input.category,
    unit: input.unit,
    minQuantity: input.minQuantity.toFixed(3),
    lastUnitPriceCents: input.lastUnitPriceCents,
    supplierId: input.supplierId || null,
    locationId: input.locationId,
    isActive: input.isActive,
  };
  if (input.id) {
    const current = await prisma.inventoryItem.findFirst({ where: { id: input.id, companyId: actor.companyId } });
    if (!current) throw new InventoryError("Artikl nije pronađen.");
    inScope(actor, current.locationId);
    await prisma.inventoryItem.update({ where: { id: current.id }, data });
    if (input.parQuantity !== undefined) await saveParLevel(actor, current.id, input.locationId, input.parQuantity);
    return current.id;
  }
  const created = await prisma.inventoryItem.create({ data: { ...data, companyId: actor.companyId, quantity: "0.000" } });
  if (input.parQuantity !== undefined) await saveParLevel(actor, created.id, input.locationId, input.parQuantity);
  return created.id;
}

export async function listSuppliers(actor: CurrentUser) {
  return prisma.supplier.findMany({ where: { companyId: actor.companyId }, orderBy: { name: "asc" } });
}

export async function saveSupplier(actor: CurrentUser, input: {
  id?: string;
  name: string;
  oib: string;
  contactName: string;
  phone: string;
  email: string;
  notes: string;
  isActive: boolean;
}) {
  assertWriter(actor);
  const data = {
    name: input.name,
    oib: input.oib || null,
    contactName: input.contactName || null,
    phone: input.phone || null,
    email: input.email || null,
    notes: input.notes || null,
    isActive: input.isActive,
  };
  try {
    if (input.id) {
      const current = await prisma.supplier.findFirst({ where: { id: input.id, companyId: actor.companyId } });
      if (!current) throw new InventoryError("Dobavljač nije pronađen.");
      await prisma.supplier.update({ where: { id: current.id }, data });
      return current.id;
    }
    const created = await prisma.supplier.create({ data: { ...data, companyId: actor.companyId } });
    return created.id;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new InventoryError("Dobavljač s tim nazivom već postoji.");
    }
    throw error;
  }
}

export async function recordMovement(actor: CurrentUser, input: {
  itemId: string;
  kind: MovementKindName;
  quantity: number;
  supplierId: string;
  unitPriceCents: number | null;
  reference: string;
  note: string;
}) {
  assertWriter(actor);
  await prisma.$transaction(async (tx) => {
    const item = await tx.inventoryItem.findFirst({ where: { id: input.itemId, companyId: actor.companyId } });
    if (!item || !item.isActive) throw new InventoryError("Artikl nije pronađen.");
    inScope(actor, item.locationId);
    if (input.supplierId) {
      const supplier = await tx.supplier.findFirst({ where: { id: input.supplierId, companyId: actor.companyId } });
      if (!supplier) throw new InventoryError("Dobavljač nije pronađen.");
    }
    const delta = movementDelta(input.kind, input.quantity);
    const next = applyDelta(qty(item.quantity), delta);
    if (next === null) throw new InventoryError("Zaliha ne može biti negativna.");
    await tx.inventoryItem.update({
      where: { id: item.id },
      data: {
        quantity: next.toFixed(3),
        ...(input.kind === "IN" && input.unitPriceCents !== null ? { lastUnitPriceCents: input.unitPriceCents } : {}),
      },
    });
    await tx.stockMovement.create({
      data: {
        companyId: actor.companyId,
        itemId: item.id,
        locationId: item.locationId,
        supplierId: input.kind === "IN" ? input.supplierId || null : null,
        createdById: actor.id,
        kind: input.kind as MovementKind,
        quantity: delta.toFixed(3),
        unitPriceCents: input.kind === "IN" ? input.unitPriceCents : null,
        reference: input.reference || null,
        note: input.note || null,
      },
    });
  });
}

export async function listMovements(actor: CurrentUser, filter: { kind?: MovementKindName; locationId?: string }) {
  return prisma.stockMovement.findMany({
    where: {
      companyId: actor.companyId,
      ...(filter.kind ? { kind: filter.kind } : {}),
      ...(filter.locationId ? { locationId: filter.locationId } : {}),
      ...(actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds } }),
    },
    include: { item: { select: { name: true, unit: true } }, location: { select: { name: true } }, supplier: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 300,
  });
}

export async function createStocktake(actor: CurrentUser, locationId: string) {
  assertWriter(actor);
  await ownLocation(actor, locationId);
  const items = await prisma.inventoryItem.findMany({
    where: { companyId: actor.companyId, locationId, isActive: true },
    orderBy: { name: "asc" },
  });
  if (items.length === 0) throw new InventoryError("Na lokaciji nema aktivnih artikala.");
  return prisma.stocktake.create({
    data: {
      companyId: actor.companyId,
      locationId,
      createdById: actor.id,
      lines: { create: items.map((item) => ({ itemId: item.id, expectedQuantity: item.quantity })) },
    },
    select: { id: true },
  });
}

export async function getStocktake(actor: CurrentUser, id: string) {
  const stocktake = await prisma.stocktake.findFirst({
    where: { id, companyId: actor.companyId, ...(actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds } }) },
    include: {
      location: { select: { name: true } },
      lines: { include: { item: { select: { name: true, unit: true } } }, orderBy: { item: { name: "asc" } } },
    },
  });
  return stocktake;
}

export async function saveStocktakeCounts(actor: CurrentUser, id: string, counts: Record<string, number>) {
  assertWriter(actor);
  const stocktake = await getStocktake(actor, id);
  if (!stocktake || stocktake.status !== "DRAFT") throw new InventoryError("Inventura nije otvorena.");
  await prisma.$transaction(
    stocktake.lines.map((line) =>
      prisma.stocktakeLine.update({
        where: { id: line.id },
        data: { countedQuantity: counts[line.id] === undefined ? null : counts[line.id].toFixed(3) },
      }),
    ),
  );
}

export async function saveStocktakeCountPartial(actor: CurrentUser, id: string, lineId: string, countedQuantity: number) {
  assertWriter(actor);
  const stocktake = await getStocktake(actor, id);
  if (!stocktake || stocktake.status !== "DRAFT") throw new InventoryError("Inventura nije otvorena.");
  const line = stocktake.lines.find((row) => row.id === lineId);
  if (!line) throw new InventoryError("Stavka inventure nije pronađena.");
  await prisma.stocktakeLine.update({
    where: { id: line.id },
    data: { countedQuantity: countedQuantity.toFixed(3) },
  });
}

export async function finalizeStocktake(actor: CurrentUser, id: string) {
  assertWriter(actor);
  await prisma.$transaction(async (tx) => {
    const stocktake = await tx.stocktake.findFirst({
      where: { id, companyId: actor.companyId, status: "DRAFT" },
      include: { lines: true },
    });
    if (!stocktake) throw new InventoryError("Inventura nije otvorena.");
    inScope(actor, stocktake.locationId);
    for (const line of stocktake.lines) {
      if (line.countedQuantity === null) throw new InventoryError("Unesite prebrojanu količinu za svaki artikl.");
      const item = await tx.inventoryItem.findFirst({ where: { id: line.itemId, companyId: actor.companyId } });
      if (!item) throw new InventoryError("Artikl nije pronađen.");
      const current = qty(item.quantity);
      const counted = qty(line.countedQuantity);
      const delta = stocktakeDelta(current, counted);
      const next = applyDelta(current, delta);
      if (next === null) throw new InventoryError("Zaliha ne može biti negativna.");
      if (delta !== 0) {
        await tx.inventoryItem.update({ where: { id: item.id }, data: { quantity: next.toFixed(3) } });
        await tx.stockMovement.create({
          data: {
            companyId: actor.companyId,
            itemId: item.id,
            locationId: item.locationId,
            stocktakeId: stocktake.id,
            createdById: actor.id,
            kind: "ADJUSTMENT",
            quantity: delta.toFixed(3),
            note: "Inventura",
          },
        });
      }
    }
    await tx.stocktake.update({ where: { id: stocktake.id }, data: { status: "FINALIZED", finalizedAt: new Date() } });
  });
}

export async function listStocktakes(actor: CurrentUser) {
  return prisma.stocktake.findMany({
    where: { companyId: actor.companyId, ...(actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds } }) },
    include: { location: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
}
