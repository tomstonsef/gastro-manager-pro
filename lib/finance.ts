import "server-only";
import type { FinanceCategory, FinanceKind, PaymentStatus } from "@prisma/client";
import { writeAudit } from "@/lib/audit";
import type { CurrentUser } from "@/lib/auth";
import { categoryMatchesKind, isOverdue, summarizeMonth, type FinanceKindName, type PaymentStatusName } from "@/lib/finance-rules";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageFinance } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export class FinanceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FinanceError";
  }
}

function assertFinance(actor: CurrentUser) {
  if (!canManageFinance(actor.role)) throw new FinanceError("Nemate ovlast za financije.");
}

function inScope(actor: CurrentUser, locationId: string) {
  if (!actor.managesAllLocations && !actor.locationIds.includes(locationId)) {
    throw new FinanceError("Lokacija nije u vašem opsegu.");
  }
}

export type FinanceFilter = {
  month: string;
  kind?: FinanceKindName;
  category?: string;
  status?: "unpaid" | "overdue" | "paid";
  supplierId?: string;
  q?: string;
};

function monthRange(month: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;
  const year = Number(match[1]);
  const mon = Number(match[2]);
  if (mon < 1 || mon > 12) return null;
  return { start: new Date(Date.UTC(year, mon - 1, 1)), next: new Date(Date.UTC(year, mon, 1)) };
}

export async function financeBundle(actor: CurrentUser, filter: FinanceFilter) {
  assertFinance(actor);
  const range = monthRange(filter.month);
  if (!range) throw new FinanceError("Mjesec nije ispravan.");
  const today = zagrebDay(new Date());
  const rows = await prisma.financeEntry.findMany({
    where: {
      companyId: actor.companyId,
      occurredAt: { gte: range.start, lt: range.next },
      ...(actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds.length ? actor.locationIds : ["___none___"] } }),
    },
    include: { location: { select: { name: true } }, supplier: { select: { name: true } } },
    orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
  });
  const mapped = rows.map((row) => {
    const dueIso = row.dueDate ? row.dueDate.toISOString().slice(0, 10) : null;
    return {
      ...row,
      dueIso,
      occurredIso: row.occurredAt.toISOString().slice(0, 10),
      overdue: isOverdue(row.paymentStatus, dueIso, today),
    };
  });
  const summary = summarizeMonth(
    mapped.map((row) => ({
      kind: row.kind,
      category: row.category,
      amountCents: row.amountCents,
      paymentStatus: row.paymentStatus,
      dueDate: row.dueIso,
    })),
    today,
  );
  const q = filter.q?.trim().toLowerCase() ?? "";
  const entries = mapped.filter((row) => {
    if (filter.kind && row.kind !== filter.kind) return false;
    if (filter.category && row.category !== filter.category) return false;
    if (filter.supplierId && row.supplierId !== filter.supplierId) return false;
    if (filter.status === "paid" && row.paymentStatus !== "PAID") return false;
    if (filter.status === "unpaid" && row.paymentStatus !== "UNPAID") return false;
    if (filter.status === "overdue" && !row.overdue) return false;
    if (q && !`${row.title} ${row.invoiceNumber ?? ""} ${row.notes ?? ""}`.toLowerCase().includes(q)) return false;
    return true;
  });
  return { entries, summary, today };
}

export async function saveFinanceEntry(actor: CurrentUser, input: {
  id?: string;
  kind: FinanceKindName;
  category: string;
  occurredAt: Date;
  dueDate: Date | null;
  paymentStatus: PaymentStatusName;
  amountCents: number;
  invoiceNumber: string;
  supplierId: string;
  documentId: string;
  title: string;
  notes: string;
  locationId: string;
}) {
  assertFinance(actor);
  if (!categoryMatchesKind(input.kind, input.category)) throw new FinanceError("Kategorija ne odgovara vrsti unosa.");
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) throw new FinanceError("Iznos mora biti veći od nule.");
  const title = input.title.trim();
  if (title.length < 2 || title.length > 140) throw new FinanceError("Naziv mora imati 2 do 140 znakova.");
  const location = await prisma.location.findFirst({ where: { id: input.locationId, companyId: actor.companyId }, select: { id: true } });
  if (!location) throw new FinanceError("Lokacija nije pronađena.");
  inScope(actor, location.id);
  if (input.supplierId) {
    const supplier = await prisma.supplier.findFirst({ where: { id: input.supplierId, companyId: actor.companyId }, select: { id: true } });
    if (!supplier) throw new FinanceError("Dobavljač nije pronađen.");
  }
  if (input.documentId) {
    const document = await prisma.document.findFirst({ where: { id: input.documentId, companyId: actor.companyId }, select: { id: true } });
    if (!document) throw new FinanceError("Dokument nije pronađen.");
  }
  const paidAt = input.paymentStatus === "PAID" ? new Date() : null;
  const data = {
    kind: input.kind as FinanceKind,
    category: input.category as FinanceCategory,
    occurredAt: input.occurredAt,
    dueDate: input.dueDate,
    paymentStatus: input.paymentStatus as PaymentStatus,
    amountCents: input.amountCents,
    invoiceNumber: input.invoiceNumber.trim() || null,
    supplierId: input.supplierId || null,
    documentId: input.documentId || null,
    title,
    notes: input.notes.trim() || null,
    locationId: location.id,
  };
  if (input.id) {
    const current = await prisma.financeEntry.findFirst({ where: { id: input.id, companyId: actor.companyId } });
    if (!current) throw new FinanceError("Unos nije pronađen.");
    inScope(actor, current.locationId);
    await prisma.financeEntry.update({
      where: { id: current.id },
      data: { ...data, paidAt: input.paymentStatus === "PAID" ? current.paidAt ?? paidAt : null },
    });
    await writeAudit(actor, "FINANCE_UPDATE", "FinanceEntry", current.id, `Financijski unos „${title}” je ažuriran.`);
    return current.id;
  }
  const created = await prisma.financeEntry.create({
    data: { ...data, paidAt, companyId: actor.companyId, createdById: actor.id },
  });
  await writeAudit(actor, "FINANCE_CREATE", "FinanceEntry", created.id, `Financijski unos „${title}” je dodan.`);
  return created.id;
}

export async function markFinancePaid(actor: CurrentUser, id: string) {
  assertFinance(actor);
  const current = await prisma.financeEntry.findFirst({ where: { id, companyId: actor.companyId } });
  if (!current) throw new FinanceError("Unos nije pronađen.");
  inScope(actor, current.locationId);
  if (current.paymentStatus === "PAID") return;
  await prisma.financeEntry.update({ where: { id: current.id }, data: { paymentStatus: "PAID", paidAt: new Date() } });
  await writeAudit(actor, "FINANCE_PAID", "FinanceEntry", current.id, `Financijski unos „${current.title}” je označen plaćenim.`);
}

export async function deleteFinanceEntry(actor: CurrentUser, id: string) {
  assertFinance(actor);
  const current = await prisma.financeEntry.findFirst({ where: { id, companyId: actor.companyId } });
  if (!current) throw new FinanceError("Unos nije pronađen.");
  inScope(actor, current.locationId);
  await prisma.financeEntry.delete({ where: { id: current.id } });
  await writeAudit(actor, "FINANCE_DELETE", "FinanceEntry", current.id, `Financijski unos „${current.title}” je obrisan.`);
}
