import "server-only";
import type { Prisma } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { FINANCE_CATEGORY_LABELS } from "@/lib/finance-rules";
import { loadWeeklyFoodCostCards } from "@/lib/food-cost";
import { canManageCompany, canManageFinance } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { buildXlsx } from "@/lib/xlsx";
import {
  DOUBLE_COUNT_RULES,
  FIXED_COST_CATEGORIES,
  FIXED_COST_CATEGORY_LABELS,
  PAYROLL_SOURCE_LABELS,
  REMARIS_SALES_IMPORT_FORBIDDEN,
  WEEKLY_RESULT_FORBIDDEN,
  WEEKLY_RESULT_WRITE_FORBIDDEN,
  currentIsoWeek,
  daysInMonth,
  emptyDay,
  fixedCostOnDay,
  formatHrMoney,
  formatIsoHr,
  inclusiveDays,
  isoWeeksOfYear,
  monthKey,
  DEFAULT_REMARIS_OBJECT_MAP,
  isGlovoPayment,
  isWoltPayment,
  matchLocationHint,
  parseDailySalesImport,
  parseFixedCostInput,
  parseMoney,
  parseWeekKey,
  payrollSourceForMonth,
  rezijeCategories,
  rollupWeek,
  roundMoney,
  spreadEvenly,
  yearDateRange,
  DEFAULT_PURCHASE_VAT_FALLBACK_PCT,
  derivedSalesVatRatePct,
  fixedCostBasisAmount,
  parseBasis,
  purchaseAmounts,
  basisLabel,
  basisTitle,
  moneyHeader,
  type ResultBasis,
  type DayBucket,
  type ExpandedDailySale,
  type FixedCostCategoryName,
  type FixedCostFrequencyName,
  type IsoWeek,
  type ParsedFixedCost,
  type PayrollSource,
} from "@/lib/weekly-result-rules";
import type {
  FixedCostView,
  LocationOption,
  PayrollOverrideView,
  WeekDetail,
  WeeklyResultBundle,
} from "@/lib/weekly-result-types";

export type { FixedCostView, LocationOption, PayrollOverrideView, WeekDetail, WeeklyResultBundle };

export class WeeklyResultError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WeeklyResultError";
  }
}

function assertReader(actor: CurrentUser) {
  if (!canManageFinance(actor.role)) throw new WeeklyResultError(WEEKLY_RESULT_FORBIDDEN);
}

function assertWriter(actor: CurrentUser) {
  if (!canManageCompany(actor.role)) throw new WeeklyResultError(WEEKLY_RESULT_WRITE_FORBIDDEN);
}

function decimal(value: Prisma.Decimal | number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

function isoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function utcDate(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

function locationScope(actor: CurrentUser, locationId: string | null): Prisma.StringNullableFilter | string | undefined {
  if (locationId) {
    if (!actor.managesAllLocations && !actor.locationIds.includes(locationId)) {
      throw new WeeklyResultError("Lokacija nije u vašem opsegu.");
    }
    return locationId;
  }
  if (actor.managesAllLocations) return undefined;
  return undefined;
}

function matchesLocation(
  actor: CurrentUser,
  rowLocationId: string | null,
  filterLocationId: string | null,
  companyWideWhenUnscoped: boolean,
): boolean {
  if (filterLocationId) {
    if (rowLocationId === filterLocationId) return true;
    return companyWideWhenUnscoped && rowLocationId === null;
  }
  if (actor.managesAllLocations) return true;
  if (rowLocationId === null) return true;
  return actor.locationIds.includes(rowLocationId);
}

function foldName(value: string): string {
  return value.trim().toLocaleLowerCase("hr-HR");
}

async function loadLocations(actor: CurrentUser): Promise<LocationOption[]> {
  return prisma.location.findMany({
    where: {
      companyId: actor.companyId,
      isActive: true,
      ...(actor.managesAllLocations ? {} : { id: { in: actor.locationIds.length ? actor.locationIds : ["___none___"] } }),
    },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

function ensureDay(days: Map<string, DayBucket>, date: string): DayBucket {
  const existing = days.get(date);
  if (existing) return existing;
  const created = emptyDay(date);
  days.set(date, created);
  return created;
}

function addFixed(day: DayBucket, category: FixedCostCategoryName, amount: number) {
  day.fixedByCategory[category] = roundMoney(day.fixedByCategory[category] + amount);
}

export async function importRemarisDailySales(actor: CurrentUser, body: unknown) {
  if (!canManageCompany(actor.role)) throw new WeeklyResultError(REMARIS_SALES_IMPORT_FORBIDDEN);
  const parsed = parseDailySalesImport(body);
  if (!parsed.ok) throw new WeeklyResultError(parsed.error);
  await ensureDefaultObjectMaps(actor.companyId);
  const maps = await prisma.remarisObjectMap.findMany({
    where: { companyId: actor.companyId },
    select: { objectName: true, locationId: true },
  });
  const locations = await prisma.location.findMany({
    where: { companyId: actor.companyId },
    select: { id: true, name: true },
  });
  const byMap = new Map(maps.map((row) => [foldName(row.objectName), row.locationId]));
  const byName = new Map(locations.map((location) => [foldName(location.name), location.id]));
  const byId = new Set(locations.map((location) => location.id));
  let upserted = 0;
  for (const row of parsed.rows) {
    const locationId = resolveLocationId(row, byMap, byName, byId);
    await prisma.remarisDailySales.upsert({
      where: {
        companyId_date_objectName_register_paymentType_sourceRef: {
          companyId: actor.companyId,
          date: utcDate(row.date),
          objectName: row.objectName,
          register: row.register,
          paymentType: row.paymentType,
          sourceRef: row.sourceRef,
        },
      },
      create: {
        companyId: actor.companyId,
        locationId,
        objectName: row.objectName,
        register: row.register,
        date: utcDate(row.date),
        paymentType: row.paymentType,
        receiptCount: row.receiptCount,
        netAmount: row.netAmount,
        vatAmount: row.vatAmount,
        pnpAmount: row.pnpAmount,
        grossAmount: row.grossAmount,
        source: row.source,
        sourceRef: row.sourceRef,
        createdById: actor.id,
      },
      update: {
        locationId,
        receiptCount: row.receiptCount,
        netAmount: row.netAmount,
        vatAmount: row.vatAmount,
        pnpAmount: row.pnpAmount,
        grossAmount: row.grossAmount,
        source: row.source,
        importedAt: new Date(),
      },
    });
    upserted += 1;
  }
  await writeAudit(actor, "IMPORT", "RemarisDailySales", actor.companyId, `Uvoz Remaris prometa: ${upserted} dnevnih redaka`);
  return { upserted, expanded: parsed.rows.length };
}

function resolveLocationId(
  row: ExpandedDailySale,
  byMap: Map<string, string>,
  byName: Map<string, string>,
  byId: Set<string>,
): string | null {
  if (row.locationId && byId.has(row.locationId)) return row.locationId;
  return byMap.get(foldName(row.objectName)) ?? byName.get(foldName(row.objectName)) ?? null;
}

async function ensureDefaultObjectMaps(companyId: string) {
  const [locations, existing] = await Promise.all([
    prisma.location.findMany({ where: { companyId, isActive: true }, select: { id: true, name: true } }),
    prisma.remarisObjectMap.findMany({ where: { companyId }, select: { objectName: true } }),
  ]);
  const have = new Set(existing.map((row) => foldName(row.objectName)));
  for (const preset of DEFAULT_REMARIS_OBJECT_MAP) {
    if (have.has(foldName(preset.objectName))) continue;
    const location = locations.find((item) => matchLocationHint(item.name, preset.locationHints));
    if (!location) continue;
    await prisma.remarisObjectMap.create({
      data: { companyId, objectName: preset.objectName, locationId: location.id },
    });
  }
}

export async function saveObjectMap(actor: CurrentUser, input: { objectName?: unknown; locationId?: unknown }) {
  assertWriter(actor);
  const objectName = typeof input.objectName === "string" ? input.objectName.trim() : "";
  const locationId = typeof input.locationId === "string" ? input.locationId.trim() : "";
  if (!objectName) throw new WeeklyResultError("Naziv Remaris lokala je obavezan.");
  const location = await prisma.location.findFirst({ where: { id: locationId, companyId: actor.companyId }, select: { id: true } });
  if (!location) throw new WeeklyResultError("Lokacija nije pronađena.");
  const saved = await prisma.remarisObjectMap.upsert({
    where: { companyId_objectName: { companyId: actor.companyId, objectName } },
    create: { companyId: actor.companyId, objectName, locationId },
    update: { locationId },
  });
  await prisma.remarisDailySales.updateMany({
    where: { companyId: actor.companyId, objectName },
    data: { locationId },
  });
  await writeAudit(actor, "UPSERT", "RemarisObjectMap", saved.id, `Mapiran Remaris lokal „${objectName}”`);
  return saved.id;
}

export async function saveFixedCost(actor: CurrentUser, input: unknown, id?: string) {
  assertWriter(actor);
  const parsed = parseFixedCostInput((input ?? {}) as ParsedFixedCost);
  if (!parsed.ok) throw new WeeklyResultError(parsed.error);
  if (parsed.value.locationId) {
    const location = await prisma.location.findFirst({
      where: { id: parsed.value.locationId, companyId: actor.companyId },
      select: { id: true },
    });
    if (!location) throw new WeeklyResultError("Lokacija nije pronađena.");
  }
  const data = {
    locationId: parsed.value.locationId,
    category: parsed.value.category,
    name: parsed.value.name,
    amount: parsed.value.amount,
    vatAmount: parsed.value.vatAmount,
    vatDeductible: parsed.value.vatDeductible,
    frequency: parsed.value.frequency,
    validFrom: utcDate(parsed.value.validFrom),
    validTo: parsed.value.validTo ? utcDate(parsed.value.validTo) : null,
    note: parsed.value.note,
  };
  if (id) {
    const existing = await prisma.fixedCost.findFirst({ where: { id, companyId: actor.companyId } });
    if (!existing) throw new WeeklyResultError("Fiksni trošak nije pronađen.");
    const updated = await prisma.fixedCost.update({ where: { id }, data });
    await writeAudit(actor, "UPDATE", "FixedCost", updated.id, `Ažuriran fiksni trošak „${updated.name}”`);
    return updated.id;
  }
  const created = await prisma.fixedCost.create({
    data: { ...data, companyId: actor.companyId, createdById: actor.id },
  });
  await writeAudit(actor, "CREATE", "FixedCost", created.id, `Dodan fiksni trošak „${created.name}”`);
  return created.id;
}

export async function deleteFixedCost(actor: CurrentUser, id: string) {
  assertWriter(actor);
  const existing = await prisma.fixedCost.findFirst({ where: { id, companyId: actor.companyId } });
  if (!existing) throw new WeeklyResultError("Fiksni trošak nije pronađen.");
  await prisma.fixedCost.delete({ where: { id } });
  await writeAudit(actor, "DELETE", "FixedCost", id, `Obrisan fiksni trošak „${existing.name}”`);
}

export async function savePayrollOverride(actor: CurrentUser, input: {
  year?: unknown;
  month?: unknown;
  amount?: unknown;
  locationId?: unknown;
  note?: unknown;
}) {
  assertWriter(actor);
  const year = Number(input.year);
  const month = Number(input.month);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new WeeklyResultError("Godina nije ispravna.");
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new WeeklyResultError("Mjesec nije ispravan.");
  const amount = parseMoney(input.amount ?? null);
  if (amount === null || amount < 0) throw new WeeklyResultError("Iznos plaća nije ispravan.");
  const locationId = typeof input.locationId === "string" && input.locationId.trim() ? input.locationId.trim() : null;
  if (locationId) {
    const location = await prisma.location.findFirst({ where: { id: locationId, companyId: actor.companyId }, select: { id: true } });
    if (!location) throw new WeeklyResultError("Lokacija nije pronađena.");
  }
  const locationKey = locationId ?? "";
  const note = typeof input.note === "string" && input.note.trim() ? input.note.trim() : null;
  const saved = await prisma.payrollMonthOverride.upsert({
    where: { companyId_locationKey_year_month: { companyId: actor.companyId, locationKey, year, month } },
    create: {
      companyId: actor.companyId,
      locationId,
      locationKey,
      year,
      month,
      amount,
      note,
      createdById: actor.id,
    },
    update: { amount, note, locationId },
  });
  await writeAudit(actor, "UPSERT", "PayrollMonthOverride", saved.id, `Ručni trošak plaća ${year}-${String(month).padStart(2, "0")}`);
  return saved.id;
}

export async function deletePayrollOverride(actor: CurrentUser, id: string) {
  assertWriter(actor);
  const existing = await prisma.payrollMonthOverride.findFirst({ where: { id, companyId: actor.companyId } });
  if (!existing) throw new WeeklyResultError("Ručni unos plaća nije pronađen.");
  await prisma.payrollMonthOverride.delete({ where: { id } });
  await writeAudit(actor, "DELETE", "PayrollMonthOverride", id, "Obrisan ručni trošak plaća");
}

export async function saveWeeklySettings(actor: CurrentUser, input: { woltSalesAlreadyInRemaris?: unknown; purchaseVatRatePct?: unknown }) {
  assertWriter(actor);
  const flag = input.woltSalesAlreadyInRemaris === true || input.woltSalesAlreadyInRemaris === "true" || input.woltSalesAlreadyInRemaris === "on";
  const rateProvided = Object.prototype.hasOwnProperty.call(input, "purchaseVatRatePct");
  const rateRaw = input.purchaseVatRatePct;
  const rate = rateRaw === null || rateRaw === undefined || rateRaw === "" ? null : parseMoney(rateRaw);
  if (rateProvided && rateRaw !== null && rateRaw !== undefined && rateRaw !== "" && (rate === null || rate < 0 || rate > 100)) {
    throw new WeeklyResultError("Procijenjena stopa PDV-a na nabavu nije ispravna.");
  }
  await prisma.company.update({
    where: { id: actor.companyId },
    data: {
      woltSalesAlreadyInRemaris: flag,
      ...(rateProvided ? { purchaseVatRatePct: rate } : {}),
    },
  });
  await writeAudit(actor, "UPDATE", "Company", actor.companyId, flag ? "Wolt prodaja označena kao već u Remaris prometu" : "Wolt prodaja više nije označena kao već u Remaris prometu");
  return { woltSalesAlreadyInRemaris: flag, purchaseVatRatePct: rate };
}

type Loaded = {
  days: Map<string, DayBucket>;
  payrollMonths: { month: string; source: PayrollSource; label: string; amount: number }[];
  remarisRows: { date: string; objectName: string; register: string; paymentType: string; receiptCount: number; net: number; vat: number; pnp: number; gross: number; locationId: string | null }[];
  woltRows: { brandName: string; periodFrom: string; periodTo: string; grossSales: number; commissionNet: number; commissionGross: number; otherFeesNet: number; otherFees: number; invoiceVat: number; locationId: string | null }[];
  supplierRows: { date: string; supplierName: string; net: number; vat: number; gross: number; estimated: boolean }[];
  financeRows: { date: string; kind: string; category: string; title: string; amount: number; included: boolean; reason: string; locationId: string }[];
  fixedRows: { name: string; category: string; amount: number; locationId: string | null }[];
  woltInRemaris: boolean;
  purchaseVatRatePct: number;
  purchaseVatRateDerived: boolean;
};

async function loadDays(actor: CurrentUser, year: number, locationId: string | null, basis: ResultBasis): Promise<Loaded> {
  const range = yearDateRange(year);
  if (!range) throw new WeeklyResultError("Godina nije ispravna.");
  locationScope(actor, locationId);
  const from = utcDate(range.from);
  const toExclusive = utcDate(inclusiveDays(range.to, range.to)[0] === range.to ? addDay(range.to) : range.to);
  const company = await prisma.company.findUnique({
    where: { id: actor.companyId },
    select: { woltSalesAlreadyInRemaris: true, purchaseVatRatePct: true },
  });
  const woltInRemaris = company?.woltSalesAlreadyInRemaris ?? true;
  const [
    remaris,
    woltPeriods,
    spends,
    finance,
    fixedCosts,
    overrides,
    memberships,
  ] = await Promise.all([
    prisma.remarisDailySales.findMany({
      where: { companyId: actor.companyId, date: { gte: from, lt: toExclusive } },
    }),
    prisma.woltSettlementPeriod.findMany({
      where: {
        companyId: actor.companyId,
        periodFrom: { lte: utcDate(range.to) },
        periodTo: { gte: from },
      },
      include: { brand: { select: { name: true } }, corrections: true },
    }),
    prisma.remarisSupplierSpend.findMany({
      where: { companyId: actor.companyId, entryDate: { gte: from, lt: toExclusive } },
    }),
    prisma.financeEntry.findMany({
      where: { companyId: actor.companyId, occurredAt: { gte: from, lt: toExclusive } },
    }),
    prisma.fixedCost.findMany({ where: { companyId: actor.companyId } }),
    prisma.payrollMonthOverride.findMany({
      where: { companyId: actor.companyId, year: { in: [year - 1, year, year + 1] } },
    }),
    prisma.membership.findMany({
      where: { companyId: actor.companyId, status: "ACTIVE" },
      select: {
        locationId: true,
        locations: { select: { locationId: true } },
        user: { select: { id: true, salaryCents: true, startedOn: true, endedOn: true } },
      },
    }),
  ]);

  const days = new Map<string, DayBucket>();
  for (const date of inclusiveDays(range.from, range.to)) ensureDay(days, date);

  const remarisRows: Loaded["remarisRows"] = [];
  for (const row of remaris) {
    if (!matchesLocation(actor, row.locationId, locationId, false)) continue;
    const date = isoDate(row.date);
    const day = days.get(date);
    if (!day) continue;
    const gross = decimal(row.grossAmount);
    const net = decimal(row.netAmount);
    const vat = decimal(row.vatAmount);
    const pnp = decimal(row.pnpAmount);
    const revenue = basis === "net" ? net : gross;
    day.remarisRevenue = roundMoney(day.remarisRevenue + revenue);
    if (isWoltPayment(row.paymentType)) day.remarisWoltRevenue = roundMoney(day.remarisWoltRevenue + revenue);
    if (isGlovoPayment(row.paymentType)) day.remarisGlovoRevenue = roundMoney(day.remarisGlovoRevenue + revenue);
    day.outputVat = roundMoney(day.outputVat + vat);
    day.hasRemarisSales = true;
    remarisRows.push({
      date,
      objectName: row.objectName,
      register: row.register,
      paymentType: row.paymentType,
      receiptCount: row.receiptCount,
      net,
      vat,
      pnp,
      gross,
      locationId: row.locationId,
    });
  }

  const salesVat = remarisRows.reduce((sum, row) => sum + row.vat, 0);
  const salesNet = remarisRows.reduce((sum, row) => sum + row.net, 0);
  const configuredRate = company?.purchaseVatRatePct === null || company?.purchaseVatRatePct === undefined
    ? null
    : decimal(company.purchaseVatRatePct);
  const derivedRate = derivedSalesVatRatePct(salesVat, salesNet);
  const purchaseVatRatePct = configuredRate ?? derivedRate ?? DEFAULT_PURCHASE_VAT_FALLBACK_PCT;
  const purchaseVatRateDerived = configuredRate === null;

  const woltRows: Loaded["woltRows"] = [];
  for (const period of woltPeriods) {
    if (!matchesLocation(actor, period.locationId, locationId, false)) continue;
    const periodDays = inclusiveDays(isoDate(period.periodFrom), isoDate(period.periodTo));
    if (periodDays.length === 0) continue;
    const sales = spreadEvenly(basis === "net" ? decimal(period.grossSalesNet) : decimal(period.grossSales), periodDays.length);
    const commissionNet = spreadEvenly(decimal(period.commissionNet), periodDays.length);
    const commissionGross = spreadEvenly(decimal(period.commissionGross), periodDays.length);
    const feeGross = decimal(period.transactionFeeGross)
      + decimal(period.marketingAdsGross)
      + decimal(period.equipmentTabletGross)
      + decimal(period.additionalFeesGross)
      + decimal(period.otherItemsGross)
      - decimal(period.merchantCreditsGross);
    const feeNet = decimal(period.transactionFeeNet)
      + decimal(period.marketingAdsNet)
      + decimal(period.equipmentTabletNet)
      + decimal(period.additionalFeesNet)
      + decimal(period.otherItemsNet)
      - decimal(period.merchantCreditsNet);
    const deductionNet = period.corrections
      .filter((line) => decimal(line.gross) < 0 || decimal(line.net) < 0)
      .reduce((sum, line) => sum + Math.abs(decimal(line.net) || decimal(line.gross)), 0);
    const deductionGross = decimal(period.correctionsDeductionsGross);
    const otherFeesNet = roundMoney(
      (decimal(period.invoiceTotalNet) > 0
        ? Math.max(0, decimal(period.invoiceTotalNet) - decimal(period.commissionNet))
        : feeNet) + deductionNet,
    );
    const otherFeesGross = roundMoney(feeGross + deductionGross);
    const otherFees = spreadEvenly(basis === "net" ? otherFeesNet : otherFeesGross, periodDays.length);
    const invoiceVat = spreadEvenly(decimal(period.invoiceTotalVat), periodDays.length);
    woltRows.push({
      brandName: period.brand.name,
      periodFrom: isoDate(period.periodFrom),
      periodTo: isoDate(period.periodTo),
      grossSales: decimal(period.grossSales),
      commissionNet: decimal(period.commissionNet),
      commissionGross: decimal(period.commissionGross),
      otherFeesNet,
      otherFees: otherFeesGross,
      invoiceVat: decimal(period.invoiceTotalVat),
      locationId: period.locationId,
    });
    periodDays.forEach((date, index) => {
      const day = days.get(date);
      if (!day) return;
      day.hasWoltPeriod = true;
      if (!woltInRemaris) day.woltRevenue = roundMoney(day.woltRevenue + (sales[index] ?? 0));
      day.woltCommissionNet = roundMoney(day.woltCommissionNet + (commissionNet[index] ?? 0));
      day.woltCommissionGross = roundMoney(day.woltCommissionGross + (commissionGross[index] ?? 0));
      day.woltOtherFees = roundMoney(day.woltOtherFees + (otherFees[index] ?? 0));
      day.inputVat = roundMoney(day.inputVat + (invoiceVat[index] ?? 0));
    });
  }

  const supplierRows: Loaded["supplierRows"] = [];
  const spendDays = new Set<string>();
  if (!locationId) {
    for (const row of spends) {
      const date = isoDate(row.entryDate);
      const day = days.get(date);
      if (!day) continue;
      const amounts = purchaseAmounts({
        gross: decimal(row.grossAmount),
        net: decimal(row.netAmount),
        vat: decimal(row.vatAmount),
        vatSplitKnown: row.vatSplitKnown,
        ratePct: purchaseVatRatePct,
      });
      const spend = basis === "net" ? amounts.net : amounts.gross;
      day.supplierSpend = roundMoney(day.supplierSpend + spend);
      const inputVat = amounts.estimated && basis === "net" ? 0 : amounts.vat;
      day.inputVat = roundMoney(day.inputVat + inputVat);
      day.purchaseEstimated = day.purchaseEstimated || (basis === "gross" && amounts.estimated);
      day.hasSupplierSpend = true;
      spendDays.add(date);
      supplierRows.push({ date, supplierName: row.supplierName, net: amounts.net, vat: amounts.vat, gross: amounts.gross, estimated: amounts.estimated });
    }
  }

  const financePlaceMonths = new Set<string>();
  for (const entry of finance) {
    if (entry.kind === "EXPENSE" && entry.category === "PLACE") {
      if (!matchesLocation(actor, entry.locationId, locationId, false)) continue;
      financePlaceMonths.add(monthKey(isoDate(entry.occurredAt)));
    }
  }

  const months = new Set<string>();
  for (const date of inclusiveDays(range.from, range.to)) months.add(monthKey(date));
  const payrollMonths: Loaded["payrollMonths"] = [];
  const payrollByMonth = new Map<string, { source: PayrollSource; amount: number }>();

  const contractByMonth = new Map<string, number>();
  for (const month of months) {
    const [yy, mm] = month.split("-").map(Number);
    const start = `${month}-01`;
    const end = `${month}-${String(daysInMonth(yy!, mm!)).padStart(2, "0")}`;
    let total = 0;
    const seen = new Set<string>();
    for (const membership of memberships) {
      if (seen.has(membership.user.id)) continue;
      const assigned = [
        membership.locationId,
        ...membership.locations.map((item) => item.locationId),
      ].filter((id): id is string => Boolean(id));
      if (locationId && assigned.length > 0 && !assigned.includes(locationId)) continue;
      if (!actor.managesAllLocations && assigned.length > 0 && !assigned.some((id) => actor.locationIds.includes(id))) continue;
      const started = membership.user.startedOn ? isoDate(membership.user.startedOn) : null;
      const ended = membership.user.endedOn ? isoDate(membership.user.endedOn) : null;
      if (started && started > end) continue;
      if (ended && ended < start) continue;
      seen.add(membership.user.id);
      total += (membership.user.salaryCents ?? 0) / 100;
    }
    contractByMonth.set(month, roundMoney(total));
  }

  for (const month of [...months].sort()) {
    const [yy, mm] = month.split("-").map(Number);
    const locationKey = locationId ?? "";
    const manual = overrides.find((row) => row.year === yy && row.month === mm && row.locationKey === locationKey)
      ?? (!locationId ? undefined : overrides.find((row) => row.year === yy && row.month === mm && row.locationKey === ""));
    const source = payrollSourceForMonth({
      hasManual: Boolean(manual),
      hasFinancePlace: financePlaceMonths.has(month),
      contractTotal: contractByMonth.get(month) ?? 0,
    });
    let amount = 0;
    if (source === "MANUAL" && manual) amount = decimal(manual.amount);
    else if (source === "FINANCE") {
      amount = finance
        .filter((entry) => entry.kind === "EXPENSE" && entry.category === "PLACE" && monthKey(isoDate(entry.occurredAt)) === month)
        .filter((entry) => matchesLocation(actor, entry.locationId, locationId, false))
        .reduce((sum, entry) => sum + entry.amountCents / 100, 0);
    } else if (source === "CONTRACTS") amount = contractByMonth.get(month) ?? 0;
    amount = roundMoney(amount);
    payrollByMonth.set(month, { source, amount });
    payrollMonths.push({ month, source, label: PAYROLL_SOURCE_LABELS[source], amount });
    if (source === "MANUAL" || source === "CONTRACTS") {
      const dim = daysInMonth(yy!, mm!);
      const daily = spreadEvenly(amount, dim);
      for (let dayNum = 1; dayNum <= dim; dayNum += 1) {
        const date = `${month}-${String(dayNum).padStart(2, "0")}`;
        const bucket = days.get(date);
        if (bucket) bucket.payroll = roundMoney(bucket.payroll + (daily[dayNum - 1] ?? 0));
      }
    }
  }

  const coveringFixed = (date: string, predicate: (category: FixedCostCategoryName) => boolean) =>
    fixedCosts.some((cost) => {
      if (!matchesLocation(actor, cost.locationId, locationId, true)) return false;
      if (!predicate(cost.category as FixedCostCategoryName)) return false;
      const fromIso = isoDate(cost.validFrom);
      const toIso = cost.validTo ? isoDate(cost.validTo) : null;
      return date >= fromIso && (!toIso || date <= toIso);
    });

  const financeRows: Loaded["financeRows"] = [];
  for (const entry of finance) {
    if (!matchesLocation(actor, entry.locationId, locationId, false)) continue;
    const date = isoDate(entry.occurredAt);
    const day = days.get(date);
    if (!day) continue;
    const amount = entry.amountCents / 100;
    const category = entry.category;
    let included = true;
    let reason = "Uključeno";
    if (entry.kind === "INCOME") {
      if (category === "PRIHOD_KASA" && day.hasRemarisSales) {
        included = false;
        reason = "Preskočeno: Remaris promet već postoji za taj dan";
      } else if (category === "PRIHOD_WOLT" && (woltInRemaris || day.hasWoltPeriod)) {
        included = false;
        reason = woltInRemaris ? "Preskočeno: Wolt je već u Remaris prometu" : "Preskočeno: Wolt obračun već pokriva taj dan";
      } else if (included) {
        day.otherRevenue = roundMoney(day.otherRevenue + amount);
      }
    } else {
      const payroll = payrollByMonth.get(monthKey(date));
      if (category === "DOBAVLJACI" && spendDays.has(date) && !locationId) {
        included = false;
        reason = "Preskočeno: Remaris nabava već postoji za taj dan";
      } else if (category === "PLACE" && payroll && payroll.source !== "FINANCE") {
        included = false;
        reason = `Preskočeno: plaće dolaze iz izvora ${PAYROLL_SOURCE_LABELS[payroll.source]}`;
      } else if (category === "PLACE" && payroll?.source === "FINANCE") {
        day.payroll = roundMoney(day.payroll + amount);
        reason = "Uključeno u plaće";
      } else if (category === "NAJAM" && coveringFixed(date, (item) => item === "NAJAM")) {
        included = false;
        reason = "Preskočeno: postoji fiksni najam za taj dan";
      } else if (category === "REZIJE" && coveringFixed(date, (item) => rezijeCategories().includes(item))) {
        included = false;
        reason = "Preskočeno: postoji fiksni režijski trošak za taj dan";
      } else if (category === "DOBAVLJACI") {
        day.supplierSpend = roundMoney(day.supplierSpend + amount);
        day.hasSupplierSpend = true;
        reason = "Uključeno u nabavu";
      } else {
        day.otherExpense = roundMoney(day.otherExpense + amount);
      }
    }
    financeRows.push({
      date,
      kind: entry.kind,
      category: FINANCE_CATEGORY_LABELS[category] ?? category,
      title: entry.title,
      amount,
      included,
      reason,
      locationId: entry.locationId,
    });
  }

  const fixedRows: Loaded["fixedRows"] = [];
  for (const cost of fixedCosts) {
    if (!matchesLocation(actor, cost.locationId, locationId, true)) continue;
    const parsed = {
      amount: decimal(cost.amount),
      frequency: cost.frequency as FixedCostFrequencyName,
      validFrom: isoDate(cost.validFrom),
      validTo: cost.validTo ? isoDate(cost.validTo) : null,
    };
    const vatAmount = cost.vatAmount === null ? null : decimal(cost.vatAmount);
    let weekAmount = 0;
    for (const date of inclusiveDays(range.from, range.to)) {
      const dailyGross = fixedCostOnDay(parsed, date);
      if (!dailyGross) continue;
      const dailyVat = vatAmount === null || parsed.amount === 0 ? null : roundMoney(vatAmount * (dailyGross / parsed.amount));
      const chosen = fixedCostBasisAmount({
        gross: dailyGross,
        vatAmount: dailyVat,
        vatDeductible: cost.vatDeductible,
        basis,
      });
      const day = days.get(date);
      if (!day) continue;
      addFixed(day, cost.category as FixedCostCategoryName, chosen.cost);
      day.inputVat = roundMoney(day.inputVat + chosen.inputVat);
      weekAmount += chosen.cost;
    }
    if (weekAmount) {
      fixedRows.push({
        name: cost.name,
        category: FIXED_COST_CATEGORY_LABELS[cost.category as FixedCostCategoryName],
        amount: roundMoney(weekAmount),
        locationId: cost.locationId,
      });
    }
  }

  return {
    days,
    payrollMonths,
    remarisRows,
    woltRows,
    supplierRows,
    financeRows,
    fixedRows,
    woltInRemaris,
    purchaseVatRatePct,
    purchaseVatRateDerived,
  };
}

function addDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function weekPayrollSources(week: IsoWeek, payrollMonths: Loaded["payrollMonths"]) {
  const months = new Set(inclusiveDays(week.from, week.to).map(monthKey));
  return payrollMonths
    .filter((row) => months.has(row.month))
    .map((row) => ({ month: row.month, source: row.source, label: row.label }));
}

function toDetail(week: IsoWeek, loaded: Loaded, locationId: string | null, basis: ResultBasis): WeekDetail {
  const totals = rollupWeek(week, loaded.days, weekPayrollSources(week, loaded.payrollMonths), {
    woltInRemaris: loaded.woltInRemaris,
    locationScoped: Boolean(locationId),
    basis,
  });
  const dates = new Set(inclusiveDays(week.from, week.to));
  return {
    ...totals,
    days: inclusiveDays(week.from, week.to).map((date) => loaded.days.get(date) ?? emptyDay(date)),
    sources: {
      remaris: loaded.remarisRows.filter((row) => dates.has(row.date)),
      wolt: loaded.woltRows.filter((row) => row.periodFrom <= week.to && row.periodTo >= week.from),
      supplier: loaded.supplierRows.filter((row) => dates.has(row.date)),
      finance: loaded.financeRows.filter((row) => dates.has(row.date)),
      fixed: loaded.fixedRows,
    },
  };
}

export async function loadWeeklyResult(
  actor: CurrentUser,
  input: { year: number; week?: string | null; locationId?: string | null; today: string; basis?: string | null },
): Promise<WeeklyResultBundle> {
  assertReader(actor);
  const year = input.year;
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new WeeklyResultError("Godina nije ispravna.");
  const locationId = input.locationId?.trim() || null;
  const basis = parseBasis(input.basis);
  await ensureDefaultObjectMaps(actor.companyId);
  const loaded = await loadDays(actor, year, locationId, basis);
  const weeksMeta = isoWeeksOfYear(year);
  const weeks = weeksMeta.map((week) =>
    rollupWeek(week, loaded.days, weekPayrollSources(week, loaded.payrollMonths), {
      woltInRemaris: loaded.woltInRemaris,
      locationScoped: Boolean(locationId),
      basis,
    }),
  );
  const requested = input.week ? parseWeekKey(input.week) : null;
  if (input.week && !requested) throw new WeeklyResultError("Tjedan nije ispravan. Koristite oblik YYYY-Www.");
  const selectedMeta = requested && requested.year === year ? requested : currentIsoWeek(input.today, year);
  const selected = toDetail(selectedMeta, loaded, locationId, basis);
  const month = selected.from.slice(0, 7);
  const monthDays = [...loaded.days.values()].filter((day) => day.date.startsWith(month));
  const monthVat = monthDays.reduce(
    (sum, day) => ({
      outputVat: roundMoney(sum.outputVat + day.outputVat),
      inputVat: roundMoney(sum.inputVat + day.inputVat),
    }),
    { outputVat: 0, inputVat: 0 },
  );
  const yearTotals = weeks.reduce(
    (sum, week) => ({
      revenue: roundMoney(sum.revenue + week.revenue),
      expense: roundMoney(sum.expense + week.expense),
      result: roundMoney(sum.result + week.result),
      remarisRevenue: roundMoney(sum.remarisRevenue + week.remarisRevenue),
      woltRevenue: roundMoney(sum.woltRevenue + week.woltRevenue),
      supplierSpend: roundMoney(sum.supplierSpend + week.supplierSpend),
      payroll: roundMoney(sum.payroll + week.payroll),
      woltCosts: roundMoney(sum.woltCosts + week.woltCosts),
      fixedTotal: roundMoney(sum.fixedTotal + week.fixedTotal),
    }),
    { revenue: 0, expense: 0, result: 0, remarisRevenue: 0, woltRevenue: 0, supplierSpend: 0, payroll: 0, woltCosts: 0, fixedTotal: 0 },
  );
  const [locations, fixedCosts, payrollOverrides, objectMaps] = await Promise.all([
    loadLocations(actor),
    prisma.fixedCost.findMany({
      where: { companyId: actor.companyId },
      include: { location: { select: { name: true } } },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    }),
    prisma.payrollMonthOverride.findMany({
      where: { companyId: actor.companyId },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    }),
    prisma.remarisObjectMap.findMany({
      where: { companyId: actor.companyId },
      include: { location: { select: { name: true } } },
      orderBy: { objectName: "asc" },
    }),
  ]);
  return {
    year,
    locationId,
    basis,
    locations,
    woltSalesAlreadyInRemaris: loaded.woltInRemaris,
    purchaseVatRatePct: loaded.purchaseVatRatePct,
    purchaseVatRateDerived: loaded.purchaseVatRateDerived,
    monthVatLiability: {
      month,
      outputVat: monthVat.outputVat,
      inputVat: monthVat.inputVat,
      vatLiability: roundMoney(monthVat.outputVat - monthVat.inputVat),
    },
    canWrite: canManageCompany(actor.role),
    selected,
    weeks,
    yearTotals,
    payrollMonths: loaded.payrollMonths.filter((row) => row.month.startsWith(String(year)) || row.month.startsWith(String(year - 1)) || row.month.startsWith(String(year + 1))),
    fixedCosts: fixedCosts
      .filter((cost) => matchesLocation(actor, cost.locationId, locationId, true))
      .map((cost) => ({
        id: cost.id,
        locationId: cost.locationId,
        locationName: cost.location?.name ?? null,
        category: cost.category as FixedCostCategoryName,
        categoryLabel: FIXED_COST_CATEGORY_LABELS[cost.category as FixedCostCategoryName],
        name: cost.name,
        amount: decimal(cost.amount),
        vatAmount: cost.vatAmount === null ? null : decimal(cost.vatAmount),
        vatDeductible: cost.vatDeductible,
        frequency: cost.frequency as FixedCostFrequencyName,
        validFrom: isoDate(cost.validFrom),
        validTo: cost.validTo ? isoDate(cost.validTo) : null,
        note: cost.note,
      })),
    payrollOverrides: payrollOverrides.map((row) => ({
      id: row.id,
      locationId: row.locationId,
      year: row.year,
      month: row.month,
      amount: decimal(row.amount),
      note: row.note,
    })),
    objectMaps: objectMaps.map((row) => ({
      id: row.id,
      objectName: row.objectName,
      locationId: row.locationId,
      locationName: row.location.name,
    })),
    rules: DOUBLE_COUNT_RULES,
    foodCost: await loadWeeklyFoodCostCards(actor, { from: selected.from, to: selected.to, locationId }).then((report) => report ? {
      theoreticalCost: report.theoreticalCost,
      actualCost: report.actualCost,
      varianceEur: report.varianceEur,
      theoreticalPct: report.theoreticalPct,
      actualPct: report.actualPct,
      variancePp: report.variancePp,
      salesNet: report.salesNet,
    } : null),
  };
}

export async function exportWeeklyResult(actor: CurrentUser, input: { year: number; week?: string | null; locationId?: string | null; today: string; basis?: string | null }) {
  const bundle = await loadWeeklyResult(actor, input);
  const header = [
    "Tjedan", "Od", "Do",
    moneyHeader("Prihod Remaris", bundle.basis),
    moneyHeader("Od toga Wolt", bundle.basis),
    moneyHeader("Od toga Glovo", bundle.basis),
    "Udio Wolt (%)",
    moneyHeader("Prihod Wolt obračun", bundle.basis),
    moneyHeader("Ostali prihod", bundle.basis),
    moneyHeader("Ukupni prihod", bundle.basis),
    moneyHeader("Nabava", bundle.basis),
    "Plaće (€)",
    "Wolt provizija neto (€)",
    "Wolt provizija bruto (€)",
    moneyHeader("Wolt ostale naknade", bundle.basis),
    ...FIXED_COST_CATEGORIES.map((category) => moneyHeader(FIXED_COST_CATEGORY_LABELS[category], bundle.basis)),
    moneyHeader("Ostali rashod", bundle.basis),
    moneyHeader("Ukupni rashod", bundle.basis),
    moneyHeader("Rezultat", bundle.basis),
    "Marža (%)", "Food cost (%)", "Labour (%)", "PDV obveza procjena (€)", "Napomene",
  ];
  const yearSheet: (string | number)[][] = [
    [`Osnova: ${basisTitle(bundle.basis)}`],
    header,
  ];
  for (const week of bundle.weeks) {
    yearSheet.push([
      week.key,
      formatIsoHr(week.from),
      formatIsoHr(week.to),
      formatHrMoney(week.remarisRevenue),
      formatHrMoney(week.remarisWoltRevenue),
      formatHrMoney(week.remarisGlovoRevenue),
      week.woltSharePct === null ? "" : formatHrMoney(week.woltSharePct),
      formatHrMoney(week.woltRevenue),
      formatHrMoney(week.otherRevenue),
      formatHrMoney(week.revenue),
      formatHrMoney(week.supplierSpend),
      formatHrMoney(week.payroll),
      formatHrMoney(week.woltCommissionNet),
      formatHrMoney(week.woltCommissionGross),
      formatHrMoney(week.woltOtherFees),
      ...FIXED_COST_CATEGORIES.map((category) => formatHrMoney(week.fixedByCategory[category])),
      formatHrMoney(week.otherExpense),
      formatHrMoney(week.expense),
      formatHrMoney(week.result),
      week.marginPct === null ? "" : formatHrMoney(week.marginPct),
      week.foodCostPct === null ? "" : formatHrMoney(week.foodCostPct),
      week.labourPct === null ? "" : formatHrMoney(week.labourPct),
      formatHrMoney(week.vatLiability),
      week.badges.join("; "),
    ]);
  }
  const selected = bundle.selected;
  const detail: (string | number)[][] = [
    ["Tjedan", selected.key],
    ["Od", formatIsoHr(selected.from)],
    ["Do", formatIsoHr(selected.to)],
    ["Osnova", basisTitle(bundle.basis)],
    [moneyHeader("Prihod", bundle.basis), formatHrMoney(selected.revenue)],
    [moneyHeader("Rashod", bundle.basis), formatHrMoney(selected.expense)],
    [moneyHeader("Dobit/Gubitak", bundle.basis), formatHrMoney(selected.result)],
    ["Marža (%)", selected.marginPct === null ? "" : formatHrMoney(selected.marginPct)],
    ["PDV obveza (procjena)", formatHrMoney(selected.vatLiability)],
    [],
    ["Izvor plaća", ...selected.payrollSources.map((row) => `${row.month}: ${row.label}`)],
    [],
    ["Datum", "Objekt", "Blagajna", "Način plaćanja", "Računi", "Neto bez PDV-a (€)", "PDV (€)", "PNP (€)", "Bruto s PDV-om (€)"],
    ...selected.sources.remaris.map((row) => [formatIsoHr(row.date), row.objectName, row.register || "—", row.paymentType || "—", row.receiptCount, formatHrMoney(row.net), formatHrMoney(row.vat), formatHrMoney(row.pnp), formatHrMoney(row.gross)]),
  ];
  const rules: (string | number)[][] = [["Pravilo"], ...bundle.rules.map((rule) => [rule])];
  const bytes = buildXlsx([
    { name: bundle.basis === "gross" ? "Tjedni s PDV-om" : "Tjedni bez PDV-a", rows: yearSheet },
    { name: "Odabrani tjedan", rows: detail },
    { name: "Pravila", rows: rules },
  ]);
  return { bytes, fileName: `tjedni-rezultat-${bundle.year}-${bundle.basis === "gross" ? "bruto" : "neto"}.xlsx` };
}

export function parseYearParam(value: string | null, fallback: number): number {
  const year = Number(value);
  if (Number.isInteger(year) && year >= 2000 && year <= 2100) return year;
  return fallback;
}
