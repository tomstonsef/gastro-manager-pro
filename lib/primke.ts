import "server-only";
import { Prisma, type GoodsReceiptStatus } from "@prisma/client";
import { writeAudit } from "@/lib/audit";
import type { CurrentUser } from "@/lib/auth";
import { documentWhere } from "@/lib/document-access";
import { applyDelta, movementDelta, roundQty } from "@/lib/inventory-rules";
import { prisma } from "@/lib/prisma";
import {
  assertTransition,
  bookingReference,
  canApproveGoodsReceipt,
  canBookGoodsReceipt,
  canCreateGoodsReceipt,
  canEditGoodsReceipt,
  canRejectGoodsReceipt,
  employeeCanEditReceipt,
  employeeCanSeeReceipt,
  employeeReceiptVisibility,
  displaySupplier,
  lineTotals,
  monthBounds,
  nextReceiptNumber,
  receiptTotals,
  receiptYear,
  type ReceiptLineDraft,
  type ReceiptStatus,
} from "@/lib/primke-rules";

export class PrimkeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PrimkeError";
  }
}

const qty = (value: Prisma.Decimal | number | string) => roundQty(Number(value));
const money = (value: Prisma.Decimal | number | string) => Number(value);

function inScope(actor: CurrentUser, locationId: string) {
  if (!actor.managesAllLocations && !actor.locationIds.includes(locationId)) {
    throw new PrimkeError("Lokacija nije u vašem opsegu.");
  }
}

function locationFilter(actor: CurrentUser) {
  return actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds } };
}

function receiptVisibility(actor: CurrentUser) {
  return actor.role === "EMPLOYEE" ? employeeReceiptVisibility(actor.id) : {};
}

function assertReceiptVisible(actor: CurrentUser, receipt: { createdById: string | null; status: string }) {
  if (actor.role === "EMPLOYEE" && !employeeCanSeeReceipt(actor.id, { createdById: receipt.createdById, status: receipt.status as ReceiptStatus })) {
    throw new PrimkeError("Primka nije pronađena.");
  }
}

async function ownLocation(actor: CurrentUser, locationId: string) {
  const location = await prisma.location.findFirst({
    where: { id: locationId, companyId: actor.companyId, isActive: true },
    select: { id: true, name: true },
  });
  if (!location) throw new PrimkeError("Lokacija nije pronađena.");
  inScope(actor, location.id);
  return location;
}

function wrapRule(error: unknown): never {
  if (error instanceof Error) throw new PrimkeError(error.message);
  throw error;
}

async function allocateReceiptNumber(tx: Prisma.TransactionClient, companyId: string, year: number) {
  const prefix = `${year}-`;
  const rows = await tx.goodsReceipt.findMany({
    where: { companyId, receiptNumber: { startsWith: prefix } },
    select: { receiptNumber: true },
  });
  return nextReceiptNumber(year, rows.map((row) => row.receiptNumber));
}

async function resolveSupplier(actor: CurrentUser, supplierId: string, supplierName: string) {
  if (supplierId) {
    const supplier = await prisma.supplier.findFirst({
      where: { id: supplierId, companyId: actor.companyId },
      select: { id: true, name: true },
    });
    if (!supplier) throw new PrimkeError("Dobavljač nije pronađen.");
    return { supplierId: supplier.id, supplierName: supplier.name };
  }
  const fallback = supplierName.trim();
  return { supplierId: null, supplierName: fallback || null };
}

async function resolveDocument(actor: CurrentUser, documentId: string) {
  if (!documentId) return null;
  const document = await prisma.document.findFirst({
    where: { id: documentId, companyId: actor.companyId },
    select: { id: true },
  });
  if (!document) throw new PrimkeError("Dokument nije pronađen.");
  return document.id;
}

async function preparedLines(actor: CurrentUser, locationId: string, lines: ReceiptLineDraft[]) {
  if (lines.length === 0) throw new PrimkeError("Primka mora imati barem jednu stavku.");
  const prepared = [];
  for (const [index, line] of lines.entries()) {
    const totals = lineTotals(line.quantity, line.unitPrice, line.vatRate);
    let inventoryItemId: string | null = null;
    let category = line.category.trim() || null;
    let unit = line.unit;
    let itemName = line.itemName.trim();
    if (line.inventoryItemId) {
      const item = await prisma.inventoryItem.findFirst({
        where: { id: line.inventoryItemId, companyId: actor.companyId, locationId, isActive: true },
        select: { id: true, name: true, category: true, unit: true },
      });
      if (!item) throw new PrimkeError("Skladišni artikl nije pronađen na odabranoj lokaciji.");
      inventoryItemId = item.id;
      itemName = itemName || item.name;
      category = category || item.category;
      unit = unit || item.unit;
    }
    if (itemName.length < 2) throw new PrimkeError("Naziv artikla mora imati barem 2 znaka.");
    prepared.push({
      itemName,
      inventoryItemId,
      category,
      quantity: line.quantity.toFixed(3),
      unit,
      unitPrice: line.unitPrice.toFixed(4),
      vatRate: line.vatRate.toFixed(2),
      lineNet: totals.lineNet.toFixed(2),
      lineVat: totals.lineVat.toFixed(2),
      lineGross: totals.lineGross.toFixed(2),
      sortOrder: index,
      totals,
    });
  }
  return prepared;
}

export type ReceiptListFilter = {
  status?: ReceiptStatus;
  locationId?: string;
  supplierId?: string;
  q?: string;
};

export async function listReceipts(actor: CurrentUser, filter: ReceiptListFilter) {
  const receipts = await prisma.goodsReceipt.findMany({
    where: {
      AND: [
        {
          companyId: actor.companyId,
          ...locationFilter(actor),
          ...receiptVisibility(actor),
          ...(filter.status ? { status: filter.status } : {}),
          ...(filter.locationId ? { locationId: filter.locationId } : {}),
          ...(filter.supplierId ? { supplierId: filter.supplierId } : {}),
        },
        ...(filter.q
          ? [{
              OR: [
                { receiptNumber: { contains: filter.q, mode: "insensitive" as const } },
                { invoiceNumber: { contains: filter.q, mode: "insensitive" as const } },
                { supplierName: { contains: filter.q, mode: "insensitive" as const } },
              ],
            }]
          : []),
      ],
    },
    include: {
      location: { select: { name: true } },
      supplier: { select: { name: true } },
      createdBy: { select: { fullName: true } },
    },
    orderBy: [{ receiptDate: "desc" }, { receiptNumber: "desc" }],
    take: 300,
  });
  return receipts.map((receipt) => ({
    ...receipt,
    totalNetNumber: money(receipt.totalNet),
    totalVatNumber: money(receipt.totalVat),
    totalGrossNumber: money(receipt.totalGross),
    supplierLabel: displaySupplier(receipt.supplier?.name, receipt.supplierName),
  }));
}

export async function receiptSummary(actor: CurrentUser, today: string) {
  const bounds = monthBounds(today);
  const scoped = { companyId: actor.companyId, ...locationFilter(actor), ...receiptVisibility(actor) };
  const [pending, approved, bookedMonth] = await Promise.all([
    prisma.goodsReceipt.count({ where: { ...scoped, status: "PENDING_APPROVAL" } }),
    prisma.goodsReceipt.count({ where: { ...scoped, status: "APPROVED" } }),
    prisma.goodsReceipt.findMany({
      where: {
        ...scoped,
        status: "BOOKED",
        bookedAt: {
          gte: new Date(`${bounds.from}T00:00:00.000Z`),
          lte: new Date(`${bounds.to}T23:59:59.999Z`),
        },
      },
      select: { totalGross: true },
    }),
  ]);
  const monthGross = bookedMonth.reduce((sum, row) => sum + money(row.totalGross), 0);
  return {
    pending,
    approved,
    bookedThisMonth: bookedMonth.length,
    monthGross: Math.round(monthGross * 100) / 100,
  };
}

export async function getReceipt(actor: CurrentUser, id: string) {
  const receipt = await prisma.goodsReceipt.findFirst({
    where: { id, companyId: actor.companyId, ...locationFilter(actor), ...receiptVisibility(actor) },
    include: {
      location: { select: { id: true, name: true } },
      supplier: { select: { id: true, name: true } },
      document: { select: { id: true, title: true, fileName: true } },
      createdBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
      rejectedBy: { select: { fullName: true } },
      bookedBy: { select: { fullName: true } },
      items: {
        orderBy: { sortOrder: "asc" },
        include: { inventoryItem: { select: { id: true, name: true, unit: true } } },
      },
    },
  });
  if (!receipt) return null;
  return {
    ...receipt,
    totalNetNumber: money(receipt.totalNet),
    totalVatNumber: money(receipt.totalVat),
    totalGrossNumber: money(receipt.totalGross),
    supplierLabel: displaySupplier(receipt.supplier?.name, receipt.supplierName),
    items: receipt.items.map((item) => ({
      ...item,
      quantityNumber: qty(item.quantity),
      unitPriceNumber: money(item.unitPrice),
      vatRateNumber: money(item.vatRate),
      lineNetNumber: money(item.lineNet),
      lineVatNumber: money(item.lineVat),
      lineGrossNumber: money(item.lineGross),
    })),
  };
}

export async function saveReceipt(actor: CurrentUser, input: {
  id?: string;
  locationId: string;
  supplierId: string;
  supplierName: string;
  receiptDate: string;
  invoiceNumber: string;
  invoiceDate: string;
  notes: string;
  documentId: string;
  submit: boolean;
  lines: ReceiptLineDraft[];
}) {
  if (!canCreateGoodsReceipt(actor.role)) throw new PrimkeError("Nemate ovlast za unos primke.");
  await ownLocation(actor, input.locationId);
  const year = receiptYear(input.receiptDate);
  if (!year) throw new PrimkeError("Datum primke nije ispravan.");
  const supplier = await resolveSupplier(actor, input.supplierId, input.supplierName);
  const documentId = await resolveDocument(actor, input.documentId);
  const lines = await preparedLines(actor, input.locationId, input.lines);
  const totals = receiptTotals(lines.map((line) => line.totals));
  const status: GoodsReceiptStatus = input.submit ? "PENDING_APPROVAL" : "DRAFT";

  if (input.id) {
    const current = await prisma.goodsReceipt.findFirst({
      where: { id: input.id, companyId: actor.companyId },
    });
    if (!current) throw new PrimkeError("Primka nije pronađena.");
    inScope(actor, current.locationId);
    assertReceiptVisible(actor, current);
    if (actor.role === "EMPLOYEE" && !employeeCanEditReceipt(actor.id, { createdById: current.createdById, status: current.status as ReceiptStatus })) {
      throw new PrimkeError("Možete uređivati samo vlastiti nacrt ili odbijenu primku.");
    }
    if (!canEditGoodsReceipt(current.status as ReceiptStatus)) {
      throw new PrimkeError("Primka se može uređivati samo dok je nacrt ili odbijena.");
    }
    await prisma.$transaction(async (tx) => {
      await tx.goodsReceiptItem.deleteMany({ where: { receiptId: current.id } });
      await tx.goodsReceipt.update({
        where: { id: current.id },
        data: {
          locationId: input.locationId,
          supplierId: supplier.supplierId,
          supplierName: supplier.supplierName,
          receiptDate: new Date(`${input.receiptDate}T00:00:00.000Z`),
          invoiceNumber: input.invoiceNumber.trim() || null,
          invoiceDate: input.invoiceDate ? new Date(`${input.invoiceDate}T00:00:00.000Z`) : null,
          notes: input.notes.trim() || null,
          documentId,
          status,
          totalNet: totals.totalNet.toFixed(2),
          totalVat: totals.totalVat.toFixed(2),
          totalGross: totals.totalGross.toFixed(2),
          rejectedById: status === "PENDING_APPROVAL" ? null : current.rejectedById,
          rejectedAt: status === "PENDING_APPROVAL" ? null : current.rejectedAt,
          rejectionReason: status === "PENDING_APPROVAL" ? null : current.rejectionReason,
          items: {
            create: lines.map(({ totals: _totals, ...line }) => line),
          },
        },
      });
    });
    await writeAudit(actor, "PRIMKA_UPDATE", "GoodsReceipt", current.id, `Primka ${current.receiptNumber} je ažurirana.`);
    return current.id;
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const created = await prisma.$transaction(async (tx) => {
        const receiptNumber = await allocateReceiptNumber(tx, actor.companyId, year);
        return tx.goodsReceipt.create({
          data: {
            companyId: actor.companyId,
            locationId: input.locationId,
            supplierId: supplier.supplierId,
            supplierName: supplier.supplierName,
            receiptNumber,
            receiptDate: new Date(`${input.receiptDate}T00:00:00.000Z`),
            invoiceNumber: input.invoiceNumber.trim() || null,
            invoiceDate: input.invoiceDate ? new Date(`${input.invoiceDate}T00:00:00.000Z`) : null,
            status,
            totalNet: totals.totalNet.toFixed(2),
            totalVat: totals.totalVat.toFixed(2),
            totalGross: totals.totalGross.toFixed(2),
            notes: input.notes.trim() || null,
            documentId,
            createdById: actor.id,
            items: { create: lines.map(({ totals: _totals, ...line }) => line) },
          },
          select: { id: true, receiptNumber: true },
        });
      });
      await writeAudit(actor, "PRIMKA_CREATE", "GoodsReceipt", created.id, `Primka ${created.receiptNumber} je spremljena.`);
      return created.id;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" && attempt < 4) continue;
      throw error;
    }
  }
  throw new PrimkeError("Broj primke nije moguće dodijeliti. Pokušajte ponovno.");
}

async function loadForAction(actor: CurrentUser, id: string) {
  const receipt = await prisma.goodsReceipt.findFirst({
    where: { id, companyId: actor.companyId },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  });
  if (!receipt) throw new PrimkeError("Primka nije pronađena.");
  inScope(actor, receipt.locationId);
  assertReceiptVisible(actor, receipt);
  return receipt;
}

export async function submitReceipt(actor: CurrentUser, id: string) {
  const receipt = await loadForAction(actor, id);
  try {
    assertTransition(receipt.status as ReceiptStatus, "submit", actor.role);
  } catch (error) {
    wrapRule(error);
  }
  if (receipt.items.length === 0) throw new PrimkeError("Primka mora imati barem jednu stavku.");
  await prisma.goodsReceipt.update({
    where: { id: receipt.id },
    data: {
      status: "PENDING_APPROVAL",
      rejectedById: null,
      rejectedAt: null,
      rejectionReason: null,
    },
  });
  await writeAudit(actor, "PRIMKA_SUBMIT", "GoodsReceipt", receipt.id, `Primka ${receipt.receiptNumber} je poslana na odobrenje.`);
}

export async function approveReceipt(actor: CurrentUser, id: string) {
  if (!canApproveGoodsReceipt(actor.role)) throw new PrimkeError("Samo vlasnik, voditelj ili administrator može odobriti primku.");
  const receipt = await loadForAction(actor, id);
  try {
    assertTransition(receipt.status as ReceiptStatus, "approve", actor.role);
  } catch (error) {
    wrapRule(error);
  }
  const updated = await prisma.goodsReceipt.updateMany({
    where: { id: receipt.id, companyId: actor.companyId, status: "PENDING_APPROVAL" },
    data: {
      status: "APPROVED",
      approvedById: actor.id,
      approvedAt: new Date(),
      rejectedById: null,
      rejectedAt: null,
      rejectionReason: null,
    },
  });
  if (updated.count !== 1) throw new PrimkeError("Primka više nije na čekanju odobrenja.");
  await writeAudit(actor, "PRIMKA_APPROVE", "GoodsReceipt", receipt.id, `Primka ${receipt.receiptNumber} je odobrena.`);
}

export async function rejectReceipt(actor: CurrentUser, id: string, reason: string) {
  if (!canRejectGoodsReceipt(actor.role)) throw new PrimkeError("Samo vlasnik, voditelj ili administrator može odbiti primku.");
  const trimmed = reason.trim();
  if (trimmed.length < 3) throw new PrimkeError("Upišite razlog odbijanja.");
  const receipt = await loadForAction(actor, id);
  try {
    assertTransition(receipt.status as ReceiptStatus, "reject", actor.role);
  } catch (error) {
    wrapRule(error);
  }
  const updated = await prisma.goodsReceipt.updateMany({
    where: { id: receipt.id, companyId: actor.companyId, status: "PENDING_APPROVAL" },
    data: {
      status: "REJECTED",
      rejectedById: actor.id,
      rejectedAt: new Date(),
      rejectionReason: trimmed,
      approvedById: null,
      approvedAt: null,
    },
  });
  if (updated.count !== 1) throw new PrimkeError("Primka više nije na čekanju odobrenja.");
  await writeAudit(actor, "PRIMKA_REJECT", "GoodsReceipt", receipt.id, `Primka ${receipt.receiptNumber} je odbijena.`);
}

export async function bookReceipt(actor: CurrentUser, id: string) {
  if (!canBookGoodsReceipt(actor.role)) throw new PrimkeError("Samo vlasnik, voditelj ili administrator može unijeti primku na skladište.");
  await prisma.$transaction(async (tx) => {
    const receipt = await tx.goodsReceipt.findFirst({
      where: { id, companyId: actor.companyId },
      include: { items: { orderBy: { sortOrder: "asc" } } },
    });
    if (!receipt) throw new PrimkeError("Primka nije pronađena.");
    inScope(actor, receipt.locationId);
    try {
      assertTransition(receipt.status as ReceiptStatus, "book", actor.role);
    } catch (error) {
      wrapRule(error);
    }
    const claimed = await tx.goodsReceipt.updateMany({
      where: { id: receipt.id, companyId: actor.companyId, status: "APPROVED" },
      data: { status: "BOOKED", bookedById: actor.id, bookedAt: new Date() },
    });
    if (claimed.count !== 1) throw new PrimkeError("Primka je već unesena na skladište ili nije odobrena.");
    const existingMoves = await tx.stockMovement.count({ where: { goodsReceiptId: receipt.id } });
    if (existingMoves > 0) throw new PrimkeError("Primka je već unesena na skladište.");
    const reference = bookingReference(receipt.receiptNumber);
    for (const line of receipt.items) {
      if (!line.inventoryItemId) continue;
      const item = await tx.inventoryItem.findFirst({
        where: { id: line.inventoryItemId, companyId: actor.companyId },
      });
      if (!item || !item.isActive) throw new PrimkeError(`Artikl ${line.itemName} nije dostupan na skladištu.`);
      if (item.locationId !== receipt.locationId) {
        throw new PrimkeError(`Artikl ${line.itemName} nije na lokaciji primke.`);
      }
      const delta = movementDelta("IN", qty(line.quantity));
      const next = applyDelta(qty(item.quantity), delta);
      if (next === null) throw new PrimkeError("Zaliha ne može biti negativna.");
      const unitPriceCents = Math.round(money(line.unitPrice) * 100);
      await tx.inventoryItem.update({
        where: { id: item.id },
        data: { quantity: next.toFixed(3), lastUnitPriceCents: unitPriceCents },
      });
      await tx.stockMovement.create({
        data: {
          companyId: actor.companyId,
          itemId: item.id,
          locationId: item.locationId,
          supplierId: receipt.supplierId,
          goodsReceiptId: receipt.id,
          createdById: actor.id,
          kind: "IN",
          quantity: delta.toFixed(3),
          unitPriceCents,
          reference,
          note: line.itemName,
        },
      });
    }
    await tx.auditLog.create({
      data: {
        companyId: actor.companyId,
        actorId: actor.id,
        action: "PRIMKA_BOOK",
        entityType: "GoodsReceipt",
        entityId: receipt.id,
        summary: `Primka ${receipt.receiptNumber} je unesena na skladište.`,
      },
    });
  });
}

export async function listReceiptInventoryItems(actor: CurrentUser, locationId?: string) {
  return prisma.inventoryItem.findMany({
    where: {
      companyId: actor.companyId,
      isActive: true,
      ...locationFilter(actor),
      ...(locationId ? { locationId } : {}),
    },
    select: { id: true, name: true, unit: true, category: true, locationId: true },
    orderBy: { name: "asc" },
  });
}

export async function listReceiptDocuments(actor: CurrentUser) {
  return prisma.document.findMany({
    where: documentWhere(actor, {}),
    select: { id: true, title: true, documentNumber: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}
