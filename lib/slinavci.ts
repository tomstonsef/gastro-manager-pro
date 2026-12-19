import "server-only";
import { Prisma, type RetailReceiptStatus } from "@prisma/client";
import { writeAudit } from "@/lib/audit";
import type { CurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  canDeleteSlinavac,
  canManageSlinavci,
  decimalToNumber,
  isSlinavacStatus,
  parseSlinavacItems,
  pickDefaultSlinavacLocation,
  type SlinavacItem,
  type SlinavacPatch,
  type SlinavacStatus,
} from "@/lib/slinavci-rules";

export class SlinavciError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "SlinavciError";
    this.status = status;
  }
}

export type SlinavacActor = Pick<CurrentUser, "id" | "role" | "companyId" | "locationIds" | "managesAllLocations">;

const receiptInclude = {
  location: { select: { id: true, name: true } },
  uploadedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.RetailReceiptInclude;

export type RetailReceiptRecord = Prisma.RetailReceiptGetPayload<{ include: typeof receiptInclude }>;

export type SerializedSlinavac = {
  id: string;
  companyId: string;
  locationId: string | null;
  locationName: string | null;
  uploadedById: string | null;
  uploadedByName: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: SlinavacStatus;
  remarisDocNumber: string | null;
  reviewNote: string | null;
  processedAt: string | null;
  supplierName: string | null;
  receiptDate: string | null;
  invoiceNumber: string | null;
  paymentMethod: string | null;
  isR1Verified: boolean | null;
  netAmount: number | null;
  vatAmount: number | null;
  grossAmount: number | null;
  items: SlinavacItem[];
  webhookSentAt: string | null;
  webhookError: string | null;
  createdAt: string;
  updatedAt: string;
};

function assertManager(actor: SlinavacActor) {
  if (!canManageSlinavci(actor.role)) throw new SlinavciError("Nemate ovlast za slinavce.", 403);
}

function locationScope(actor: SlinavacActor): Prisma.RetailReceiptWhereInput {
  if (actor.managesAllLocations) return {};
  return { OR: [{ locationId: null }, { locationId: { in: actor.locationIds } }] };
}

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export function serializeSlinavac(row: RetailReceiptRecord): SerializedSlinavac {
  let items: SlinavacItem[] = [];
  try {
    items = parseSlinavacItems(row.itemsJson) ?? [];
  } catch {
    items = [];
  }
  return {
    id: row.id,
    companyId: row.companyId,
    locationId: row.locationId,
    locationName: row.location?.name ?? null,
    uploadedById: row.uploadedById,
    uploadedByName: row.uploadedBy?.fullName ?? null,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    status: row.status,
    remarisDocNumber: row.remarisDocNumber,
    reviewNote: row.reviewNote,
    processedAt: iso(row.processedAt),
    supplierName: row.supplierName,
    receiptDate: iso(row.receiptDate),
    invoiceNumber: row.invoiceNumber,
    paymentMethod: row.paymentMethod,
    isR1Verified: row.isR1Verified,
    netAmount: decimalToNumber(row.netAmount),
    vatAmount: decimalToNumber(row.vatAmount),
    grossAmount: decimalToNumber(row.grossAmount),
    items,
    webhookSentAt: iso(row.webhookSentAt),
    webhookError: row.webhookError,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listSlinavci(actor: SlinavacActor, status?: string) {
  assertManager(actor);
  const where: Prisma.RetailReceiptWhereInput = { companyId: actor.companyId, ...locationScope(actor) };
  if (status) {
    if (!isSlinavacStatus(status)) throw new SlinavciError("Status nije ispravan.");
    where.status = status;
  }
  const rows = await prisma.retailReceipt.findMany({
    where,
    include: receiptInclude,
    orderBy: { createdAt: "desc" },
  });
  return rows.map(serializeSlinavac);
}

export async function getSlinavac(actor: SlinavacActor, id: string) {
  assertManager(actor);
  const row = await prisma.retailReceipt.findFirst({
    where: { id, companyId: actor.companyId, ...locationScope(actor) },
    include: receiptInclude,
  });
  return row ? serializeSlinavac(row) : null;
}

export async function getSlinavacRecord(actor: SlinavacActor, id: string) {
  assertManager(actor);
  return prisma.retailReceipt.findFirst({
    where: { id, companyId: actor.companyId, ...locationScope(actor) },
    include: receiptInclude,
  });
}

export async function getSlinavacByIdForWebhook(id: string) {
  return prisma.retailReceipt.findUnique({
    where: { id },
    include: receiptInclude,
  });
}

export async function resolveSlinavacLocation(actor: SlinavacActor, locationId?: string | null, locationName?: string | null) {
  const locations = await prisma.location.findMany({
    where: {
      companyId: actor.companyId,
      isActive: true,
      ...(actor.managesAllLocations ? {} : { id: { in: actor.locationIds } }),
    },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  if (locationId) {
    const match = locations.find((location) => location.id === locationId);
    if (!match) throw new SlinavciError("Lokacija nije pronađena.");
    return match;
  }
  if (locationName?.trim()) {
    const wanted = locationName.trim().toLowerCase();
    const match = locations.find((location) => location.name.toLowerCase() === wanted);
    if (match) return match;
  }
  return pickDefaultSlinavacLocation(locations);
}

export async function createSlinavac(
  actor: SlinavacActor,
  input: {
    id: string;
    locationId: string | null;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    storageKey: string;
  },
) {
  assertManager(actor);
  const row = await prisma.retailReceipt.create({
    data: {
      id: input.id,
      companyId: actor.companyId,
      locationId: input.locationId,
      uploadedById: actor.id,
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      storageKey: input.storageKey,
      status: "PENDING_REMARIS",
    },
    include: receiptInclude,
  });
  await writeAudit(actor, "SLINAVAC_CREATE", "RetailReceipt", row.id, "Slinavac je zaprimljen.");
  return serializeSlinavac(row);
}

export async function recordSlinavacWebhook(id: string, result: { sentAt?: Date; error?: string | null }) {
  await prisma.retailReceipt.update({
    where: { id },
    data: {
      webhookSentAt: result.sentAt ?? null,
      webhookError: result.error ?? null,
    },
  });
}

function money(value: number | null | undefined) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return new Prisma.Decimal(value.toFixed(2));
}

export async function updateSlinavac(actor: SlinavacActor | null, id: string, patch: SlinavacPatch, companyId?: string) {
  const existing = actor
    ? await prisma.retailReceipt.findFirst({
        where: { id, companyId: actor.companyId, ...locationScope(actor) },
      })
    : await prisma.retailReceipt.findFirst({
        where: { id, ...(companyId ? { companyId } : {}) },
      });
  if (!existing) throw new SlinavciError("Slinavac nije pronađen.", 404);
  if (actor) assertManager(actor);

  const nextStatus = (patch.status ?? existing.status) as RetailReceiptStatus;
  const data: Prisma.RetailReceiptUpdateInput = {};
  if (patch.status) data.status = patch.status;
  if ("remarisDocNumber" in patch) data.remarisDocNumber = patch.remarisDocNumber;
  if ("reviewNote" in patch) data.reviewNote = patch.reviewNote;
  if ("supplierName" in patch) data.supplierName = patch.supplierName;
  if ("receiptDate" in patch) data.receiptDate = patch.receiptDate;
  if ("invoiceNumber" in patch) data.invoiceNumber = patch.invoiceNumber;
  if ("paymentMethod" in patch) data.paymentMethod = patch.paymentMethod;
  if ("isR1Verified" in patch) data.isR1Verified = patch.isR1Verified;
  if ("netAmount" in patch) data.netAmount = money(patch.netAmount);
  if ("vatAmount" in patch) data.vatAmount = money(patch.vatAmount);
  if ("grossAmount" in patch) data.grossAmount = money(patch.grossAmount);
  if ("itemsJson" in patch) data.itemsJson = patch.itemsJson === null ? Prisma.JsonNull : patch.itemsJson;
  if (nextStatus === "POSTED") data.processedAt = existing.processedAt ?? new Date();
  if (patch.status && patch.status !== "POSTED") data.processedAt = null;
  if (nextStatus === "NEEDS_REVIEW") {
    const note = "reviewNote" in patch ? patch.reviewNote : existing.reviewNote;
    if (!note) throw new SlinavciError("Za status Za provjeru upišite bilješku.");
  }

  const row = await prisma.retailReceipt.update({
    where: { id: existing.id },
    data,
    include: receiptInclude,
  });
  if (actor) {
    await writeAudit(actor, "SLINAVAC_UPDATE", "RetailReceipt", row.id, "Slinavac je ažuriran.");
  }
  return serializeSlinavac(row);
}

export async function deleteSlinavac(actor: SlinavacActor, id: string) {
  if (!canDeleteSlinavac(actor.role)) throw new SlinavciError("Nemate ovlast za brisanje slinavca.", 403);
  const existing = await prisma.retailReceipt.findFirst({
    where: { id, companyId: actor.companyId, ...locationScope(actor) },
  });
  if (!existing) throw new SlinavciError("Slinavac nije pronađen.", 404);
  await prisma.retailReceipt.delete({ where: { id: existing.id } });
  await writeAudit(actor, "SLINAVAC_DELETE", "RetailReceipt", existing.id, "Slinavac je obrisan.");
  return existing;
}
