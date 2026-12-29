import "server-only";
import type { Prisma } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { canManageSupplierSpending } from "@/lib/permissions";
import { buildXlsx } from "@/lib/xlsx";
import { readSpreadsheetRows } from "@/lib/spreadsheet-read";
import {
  SUPPLIER_SPEND_FORBIDDEN,
  buildSourceRef,
  dateToIso,
  deltaPct,
  exportFileName,
  formatHrDate,
  isoToUtcDate,
  isSupplierSpendSource,
  normalizeEntry,
  previousPeriod,
  roundMoney,
  rowsToSpendEntries,
  sharePct,
  supplierMatchKey,
  type ParsedSpendRow,
  type SpendBundle,
  type SpendEntryInput,
  type SpendEntryView,
  type SpendPeriod,
  type SpendSupplierView,
  type SupplierSpendSource,
} from "@/lib/supplier-spending-rules";

export type { SpendBundle, SpendEntryView, SpendSupplierView };

export class SupplierSpendingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SupplierSpendingError";
  }
}

function assertManager(actor: CurrentUser) {
  if (!canManageSupplierSpending(actor.role)) throw new SupplierSpendingError(SUPPLIER_SPEND_FORBIDDEN);
}

function decimalNumber(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

function money(value: number): string {
  return roundMoney(value).toFixed(2);
}

function toView(row: {
  id: string;
  supplierId: string | null;
  supplierName: string;
  year: number;
  month: number;
  entryDate: Date;
  documentNumber: string;
  documentType: string;
  warehouseGroup: string | null;
  netAmount: Prisma.Decimal;
  vatAmount: Prisma.Decimal;
  grossAmount: Prisma.Decimal;
  notes: string | null;
  source: string;
  sourceRef: string | null;
  importedAt: Date;
}): SpendEntryView {
  return {
    id: row.id,
    supplierId: row.supplierId,
    supplierName: row.supplierName,
    year: row.year,
    month: row.month,
    entryDate: dateToIso(row.entryDate),
    documentNumber: row.documentNumber,
    documentType: row.documentType,
    warehouseGroup: row.warehouseGroup,
    netAmount: decimalNumber(row.netAmount),
    vatAmount: decimalNumber(row.vatAmount),
    grossAmount: decimalNumber(row.grossAmount),
    notes: row.notes,
    source: row.source,
    sourceRef: row.sourceRef,
    importedAt: row.importedAt.toISOString(),
  };
}

function matchesSearch(entry: SpendEntryView, search: string): boolean {
  if (!search) return true;
  const needle = search.toLocaleLowerCase("hr-HR");
  return entry.supplierName.toLocaleLowerCase("hr-HR").includes(needle)
    || entry.documentNumber.toLocaleLowerCase("hr-HR").includes(needle);
}

async function loadPeriodRows(companyId: string, period: SpendPeriod) {
  return prisma.remarisSupplierSpend.findMany({
    where: { companyId, year: period.year, month: period.month },
    orderBy: [{ entryDate: "desc" }, { documentNumber: "desc" }],
  });
}

export async function loadSupplierSpending(
  actor: CurrentUser,
  period: SpendPeriod,
  search = "",
): Promise<SpendBundle> {
  assertManager(actor);
  const prev = previousPeriod(period);
  const [rows, prevRows, months] = await Promise.all([
    loadPeriodRows(actor.companyId, period),
    loadPeriodRows(actor.companyId, prev),
    prisma.remarisSupplierSpend.findMany({
      where: { companyId: actor.companyId },
      distinct: ["year", "month"],
      select: { year: true, month: true },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    }),
  ]);
  const entries = rows.map(toView).filter((entry) => matchesSearch(entry, search.trim()));
  const prevEntries = prevRows.map(toView).filter((entry) => matchesSearch(entry, search.trim()));
  const prevBySupplier = new Map<string, number>();
  for (const entry of prevEntries) {
    const key = supplierMatchKey(entry.supplierName);
    prevBySupplier.set(key, roundMoney((prevBySupplier.get(key) ?? 0) + entry.netAmount));
  }
  const grouped = new Map<string, SpendSupplierView>();
  for (const entry of entries) {
    const key = supplierMatchKey(entry.supplierName);
    const current = grouped.get(key) ?? {
      supplierName: entry.supplierName,
      supplierId: entry.supplierId,
      entryCount: 0,
      netTotal: 0,
      vatTotal: 0,
      grossTotal: 0,
      sharePct: 0,
      prevGrossTotal: prevBySupplier.get(key) ?? 0,
      deltaPct: null,
      entries: [],
    };
    current.entryCount += 1;
    current.netTotal = roundMoney(current.netTotal + entry.netAmount);
    current.vatTotal = roundMoney(current.vatTotal + entry.vatAmount);
    current.grossTotal = roundMoney(current.grossTotal + entry.grossAmount);
    if (!current.supplierId && entry.supplierId) current.supplierId = entry.supplierId;
    current.entries.push(entry);
    grouped.set(key, current);
  }
  const netTotal = roundMoney(entries.reduce((sum, entry) => sum + entry.netAmount, 0));
  const grossTotal = roundMoney(entries.reduce((sum, entry) => sum + entry.grossAmount, 0));
  const suppliers = [...grouped.values()]
    .map((supplier) => ({
      ...supplier,
      sharePct: sharePct(supplier.netTotal, netTotal),
      deltaPct: deltaPct(supplier.netTotal, supplier.prevGrossTotal),
      entries: supplier.entries.sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.documentNumber.localeCompare(a.documentNumber)),
    }))
    .sort((a, b) => b.netTotal - a.netTotal || a.supplierName.localeCompare(b.supplierName, "hr"));
  const prevGrossTotal = roundMoney(prevEntries.reduce((sum, entry) => sum + entry.netAmount, 0));
  const lastImportedAt = rows.reduce<Date | null>((latest, row) => {
    if (!latest || row.importedAt > latest) return row.importedAt;
    return latest;
  }, null);
  const availableMonths = months.map((row) => ({ year: row.year, month: row.month }));
  if (!availableMonths.some((row) => row.year === period.year && row.month === period.month)) {
    availableMonths.unshift({ year: period.year, month: period.month });
  }
  return {
    period,
    totals: {
      supplierCount: suppliers.length,
      entryCount: entries.length,
      netTotal: roundMoney(entries.reduce((sum, entry) => sum + entry.netAmount, 0)),
      vatTotal: roundMoney(entries.reduce((sum, entry) => sum + entry.vatAmount, 0)),
      grossTotal,
      prevGrossTotal,
      deltaPct: deltaPct(netTotal, prevGrossTotal),
    },
    suppliers,
    availableMonths,
    lastImportedAt: lastImportedAt ? lastImportedAt.toISOString() : null,
  };
}

async function supplierIndex(companyId: string): Promise<Map<string, string>> {
  const suppliers = await prisma.supplier.findMany({
    where: { companyId },
    select: { id: true, name: true },
  });
  return new Map(suppliers.map((supplier) => [supplierMatchKey(supplier.name), supplier.id]));
}

function parseRows(rawEntries: SpendEntryInput[], fallbackDate: string): ParsedSpendRow[] {
  const parsed: ParsedSpendRow[] = [];
  for (const raw of rawEntries) {
    const row = normalizeEntry(raw, fallbackDate);
    if ("error" in row) throw new SupplierSpendingError(row.error);
    parsed.push(row);
  }
  return parsed;
}

export async function importSupplierSpending(
  actor: CurrentUser,
  input: {
    year: number;
    month: number;
    replaceMonth?: boolean;
    source?: string;
    defaultSource?: SupplierSpendSource;
    entries: SpendEntryInput[];
  },
): Promise<{ imported: number; updated: number; totalSuppliers: number; grossTotal: number }> {
  assertManager(actor);
  const source: SupplierSpendSource = input.source && isSupplierSpendSource(input.source)
    ? input.source
    : (input.defaultSource ?? "REMARIS_UPLOAD");
  const fallbackDate = `${input.year}-${String(input.month).padStart(2, "0")}-01`;
  const parsedRows = parseRows(input.entries, fallbackDate);
  if (parsedRows.length === 0) throw new SupplierSpendingError("Nema stavki za uvoz.");
  const deduped = new Map<string, ParsedSpendRow>();
  for (const row of parsedRows) deduped.set(row.sourceRef, row);
  const rows = [...deduped.values()];
  const links = await supplierIndex(actor.companyId);
  const now = new Date();
  let imported = 0;
  let updated = 0;
  await prisma.$transaction(async (tx) => {
    if (input.replaceMonth) {
      await tx.remarisSupplierSpend.deleteMany({
        where: {
          companyId: actor.companyId,
          year: input.year,
          month: input.month,
        },
      });
    }
    for (const row of rows) {
      const supplierId = links.get(supplierMatchKey(row.supplierName)) ?? null;
      const data = {
        companyId: actor.companyId,
        supplierId,
        supplierName: row.supplierName,
        year: input.year,
        month: input.month,
        entryDate: isoToUtcDate(row.entryDate),
        documentNumber: row.documentNumber,
        documentType: row.documentType,
        warehouseGroup: row.warehouseGroup,
        netAmount: money(row.netAmount),
        vatAmount: money(row.vatAmount),
        grossAmount: money(row.grossAmount),
        vatSplitKnown: row.vatSplitKnown,
        notes: row.notes,
        source,
        sourceRef: row.sourceRef,
        importedAt: now,
        createdById: actor.id,
      };
      if (input.replaceMonth) {
        await tx.remarisSupplierSpend.create({ data });
        imported += 1;
        continue;
      }
      const existing = await tx.remarisSupplierSpend.findUnique({
        where: {
          companyId_year_month_sourceRef: {
            companyId: actor.companyId,
            year: input.year,
            month: input.month,
            sourceRef: row.sourceRef,
          },
        },
        select: { id: true, vatSplitKnown: true, grossAmount: true, netAmount: true, vatAmount: true },
      }) ?? await tx.remarisSupplierSpend.findFirst({
        where: {
          companyId: actor.companyId,
          year: input.year,
          month: input.month,
          documentNumber: row.documentNumber,
          supplierName: row.supplierName,
          entryDate: isoToUtcDate(row.entryDate),
        },
        select: { id: true, vatSplitKnown: true, grossAmount: true, netAmount: true, vatAmount: true },
      });
      if (existing) {
        const keepKnownSplit = existing.vatSplitKnown && !row.vatSplitKnown && Number(existing.netAmount) === row.netAmount;
        await tx.remarisSupplierSpend.update({
          where: { id: existing.id },
          data: {
            supplierId,
            supplierName: row.supplierName,
            entryDate: isoToUtcDate(row.entryDate),
            documentNumber: row.documentNumber,
            documentType: row.documentType,
            warehouseGroup: row.warehouseGroup,
            netAmount: money(keepKnownSplit ? Number(existing.netAmount) : row.netAmount),
            vatAmount: money(keepKnownSplit ? Number(existing.vatAmount) : row.vatAmount),
            grossAmount: money(keepKnownSplit ? Number(existing.grossAmount) : row.grossAmount),
            vatSplitKnown: keepKnownSplit ? true : row.vatSplitKnown,
            notes: row.notes,
            source,
            importedAt: now,
          },
        });
        updated += 1;
      } else {
        await tx.remarisSupplierSpend.create({ data });
        imported += 1;
      }
    }
  });
  const totals = await prisma.remarisSupplierSpend.aggregate({
    where: { companyId: actor.companyId, year: input.year, month: input.month },
    _sum: { grossAmount: true },
  });
  const suppliers = await prisma.remarisSupplierSpend.findMany({
    where: { companyId: actor.companyId, year: input.year, month: input.month },
    distinct: ["supplierName"],
    select: { supplierName: true },
  });
  await writeAudit(
    actor,
    "IMPORT",
    "RemarisSupplierSpend",
    `${input.year}-${input.month}`,
    `Uvoz potrošnje dobavljača ${input.month}/${input.year}: ${imported} novih, ${updated} ažuriranih`,
  );
  return {
    imported,
    updated,
    totalSuppliers: suppliers.length,
    grossTotal: decimalNumber(totals._sum.grossAmount),
  };
}

export async function importSupplierSpendingFile(
  actor: CurrentUser,
  input: {
    year: number;
    month: number;
    replaceMonth?: boolean;
    source?: string;
    fileName: string;
    bytes: Buffer;
  },
) {
  let rows;
  try {
    rows = readSpreadsheetRows(input.bytes, input.fileName);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Datoteka nije pročitana.";
    throw new SupplierSpendingError(message);
  }
  const parsed = rowsToSpendEntries(rows);
  if (parsed.error) throw new SupplierSpendingError(parsed.error);
  return importSupplierSpending(actor, {
    year: input.year,
    month: input.month,
    replaceMonth: input.replaceMonth,
    source: input.source,
    defaultSource: "REMARIS_UPLOAD",
    entries: parsed.entries,
  });
}

export async function createSupplierSpendEntry(actor: CurrentUser, raw: SpendEntryInput & { year?: number; month?: number }) {
  assertManager(actor);
  const fallbackDate = raw.entryDate;
  const row = normalizeEntry({ ...raw, sourceRef: raw.sourceRef || undefined }, fallbackDate);
  if ("error" in row) throw new SupplierSpendingError(row.error);
  const year = raw.year ?? Number(row.entryDate.slice(0, 4));
  const month = raw.month ?? Number(row.entryDate.slice(5, 7));
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new SupplierSpendingError("Godina ili mjesec nisu ispravni.");
  }
  const links = await supplierIndex(actor.companyId);
  const created = await prisma.remarisSupplierSpend.create({
    data: {
      companyId: actor.companyId,
      supplierId: links.get(supplierMatchKey(row.supplierName)) ?? null,
      supplierName: row.supplierName,
      year,
      month,
      entryDate: isoToUtcDate(row.entryDate),
      documentNumber: row.documentNumber,
      documentType: row.documentType,
      warehouseGroup: row.warehouseGroup,
      netAmount: money(row.netAmount),
      vatAmount: money(row.vatAmount),
      grossAmount: money(row.grossAmount),
      vatSplitKnown: row.vatSplitKnown,
      notes: row.notes,
      source: "MANUAL",
      sourceRef: row.sourceRef || buildSourceRef(row),
      createdById: actor.id,
    },
  });
  await writeAudit(actor, "CREATE", "RemarisSupplierSpend", created.id, `Ručni unos ${row.supplierName} · ${row.documentNumber}`);
  return toView(created);
}

export async function deleteSupplierSpendEntry(actor: CurrentUser, id: string) {
  assertManager(actor);
  const existing = await prisma.remarisSupplierSpend.findFirst({
    where: { id, companyId: actor.companyId },
    select: { id: true, supplierName: true, documentNumber: true },
  });
  if (!existing) throw new SupplierSpendingError("Unos nije pronađen.");
  await prisma.remarisSupplierSpend.delete({ where: { id: existing.id } });
  await writeAudit(actor, "DELETE", "RemarisSupplierSpend", existing.id, `Obrisan unos ${existing.supplierName} · ${existing.documentNumber}`);
}

export async function clearSupplierSpendPeriod(actor: CurrentUser, period: SpendPeriod) {
  assertManager(actor);
  const result = await prisma.remarisSupplierSpend.deleteMany({
    where: { companyId: actor.companyId, year: period.year, month: period.month },
  });
  await writeAudit(actor, "DELETE", "RemarisSupplierSpend", `${period.year}-${period.month}`, `Obrisano razdoblje ${period.month}/${period.year} (${result.count})`);
  return result.count;
}

export async function exportSupplierSpending(actor: CurrentUser, period: SpendPeriod) {
  const bundle = await loadSupplierSpending(actor, period);
  const summary: (string | number)[][] = [[
    "Dobavljač",
    "Broj dokumenata",
    "Neto bez PDV-a (€)",
    "PDV (€)",
    "Bruto s PDV-om (€)",
    "Udio (%)",
    "Prethodni mjesec (€)",
    "Promjena (%)",
  ]];
  for (const supplier of bundle.suppliers) {
    summary.push([
      supplier.supplierName,
      supplier.entryCount,
      supplier.netTotal,
      supplier.vatTotal,
      supplier.grossTotal,
      supplier.sharePct,
      supplier.prevGrossTotal,
      supplier.deltaPct ?? "",
    ]);
  }
  summary.push([
    "UKUPNO",
    bundle.totals.entryCount,
    bundle.totals.netTotal,
    bundle.totals.vatTotal,
    bundle.totals.grossTotal,
    bundle.totals.grossTotal === 0 ? 0 : 100,
    bundle.totals.prevGrossTotal,
    bundle.totals.deltaPct ?? "",
  ]);
  const details: (string | number)[][] = [[
    "Dobavljač",
    "Datum",
    "Broj dokumenta",
    "Tip",
    "Skladište",
    "Neto bez PDV-a (€)",
    "PDV (€)",
    "Bruto s PDV-om (€)",
    "Napomena",
  ]];
  const flat = bundle.suppliers.flatMap((supplier) => supplier.entries)
    .sort((a, b) => a.supplierName.localeCompare(b.supplierName, "hr") || b.entryDate.localeCompare(a.entryDate));
  for (const entry of flat) {
    details.push([
      entry.supplierName,
      formatHrDate(entry.entryDate),
      entry.documentNumber,
      entry.documentType,
      entry.warehouseGroup ?? "",
      entry.netAmount,
      entry.vatAmount,
      entry.grossAmount,
      entry.notes ?? "",
    ]);
  }
  return {
    fileName: exportFileName(period.year, period.month),
    bytes: buildXlsx([
      { name: "Sažetak po dobavljačima", rows: summary },
      { name: "Pojedinačna potrošnja", rows: details },
    ]),
  };
}
