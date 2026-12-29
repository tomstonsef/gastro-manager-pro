import "server-only";
import { Prisma } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { canImportWoltFinance, canManageWolt } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { buildXlsx } from "@/lib/xlsx";
import { utcDate, utcRange } from "@/lib/wolt-rules";
import {
  COMMISSION_KINDS,
  WOLT_FINANCE_FORBIDDEN,
  WOLT_FINANCE_IMPORT_FORBIDDEN,
  WOLT_ORDER_PAGE_SIZE,
  commissionCheck,
  decimalString,
  foldBrand,
  formatHrMoney,
  formatIsoHr,
  kindLabel,
  mapWoltBrandName,
  monthLabel,
  otherFeesGross,
  pctString,
  roundMoney,
  summarizeFinance,
  type FinanceFilter,
  type MonthlyRow,
  type ParsedGap,
  type ParsedNotice,
  type ParsedPeriod,
} from "@/lib/wolt-finance-rules";

export class WoltFinanceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WoltFinanceError";
  }
}

export type {
  CorrectionView,
  FinanceBrandOption,
  FinanceBundle,
  GapView,
  InvoiceLineView,
  NoticeView,
  OrderView,
  PeriodView,
} from "@/lib/wolt-finance-rules";

import type {
  CorrectionView,
  FinanceBrandOption,
  FinanceBundle,
  InvoiceLineView,
  OrderView,
  PeriodView,
} from "@/lib/wolt-finance-rules";

function assertReader(actor: CurrentUser) {
  if (!canManageWolt(actor.role)) throw new WoltFinanceError(WOLT_FINANCE_FORBIDDEN);
}

function assertImporter(actor: CurrentUser) {
  if (!canImportWoltFinance(actor.role)) throw new WoltFinanceError(WOLT_FINANCE_IMPORT_FORBIDDEN);
}

function decimal(value: Prisma.Decimal | number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

function decimalOrNull(value: Prisma.Decimal | number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  return Number(value);
}

function isoDate(value: Date | null | undefined): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

function jsonIssues(value: Prisma.JsonValue | null): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item)).filter(Boolean);
}

function money(value: number): string {
  return decimalString(value) ?? "0.00";
}

function jsonValue(value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (value === null || value === undefined) return Prisma.JsonNull;
  return value as Prisma.InputJsonValue;
}

function brandScope(actor: CurrentUser) {
  if (actor.managesAllLocations) return {};
  const ids = actor.locationIds.length ? actor.locationIds : ["___none___"];
  return { locationId: { in: ids } };
}

async function loadBrands(actor: CurrentUser): Promise<FinanceBrandOption[]> {
  const rows = await prisma.woltBrand.findMany({
    where: { companyId: actor.companyId, ...brandScope(actor) },
    include: { location: { select: { name: true } } },
    orderBy: { name: "asc" },
  });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    locationId: row.locationId,
    locationName: row.location.name,
  }));
}

function periodWhere(actor: CurrentUser, filter: FinanceFilter): Prisma.WoltSettlementPeriodWhereInput {
  const range = utcRange(filter.from, filter.to);
  return {
    companyId: actor.companyId,
    periodTo: { gte: range.start, lt: range.end },
    ...(filter.brandId ? { brandId: filter.brandId } : {}),
    brand: brandScope(actor),
  };
}

function toPeriodView(row: {
  id: string;
  brandId: string;
  brandWolt: string;
  periodKey: string;
  periodFrom: Date;
  periodTo: Date;
  month: string;
  grossSales: Prisma.Decimal;
  grossSalesNet: Prisma.Decimal;
  grossSalesVat: Prisma.Decimal;
  payoutCorrections: Prisma.Decimal;
  correctionsAdditionsGross: Prisma.Decimal;
  correctionsDeductionsGross: Prisma.Decimal;
  woltInvoiceDeducted: Prisma.Decimal;
  netPayout: Prisma.Decimal;
  commissionNet: Prisma.Decimal;
  commissionVat: Prisma.Decimal;
  commissionGross: Prisma.Decimal;
  commissionBaseGross: Prisma.Decimal;
  rashodTransactionFeeGross: Prisma.Decimal;
  rashodMarketingAdsGross: Prisma.Decimal;
  rashodEquipmentTabletGross: Prisma.Decimal;
  rashodAdditionalFeesGross: Prisma.Decimal;
  rashodMerchantCreditsGross: Prisma.Decimal;
  invoiceTotalGross: Prisma.Decimal;
  invoiceTotalNet: Prisma.Decimal;
  invoiceTotalVat: Prisma.Decimal;
  invoiceDocumentNumber: string | null;
  invoiceDocumentDate: Date | null;
  invoiceDueDate: Date | null;
  payoutDocumentDate: Date | null;
  salesDocumentNumber: string | null;
  salesDocumentDate: Date | null;
  orderCount: number;
  ordersWoltPlus: number;
  ordersPickup: number;
  effectiveCommissionPct: Prisma.Decimal;
  validationOk: boolean;
  validationIssues: Prisma.JsonValue | null;
  prihodGrossSales: Prisma.Decimal;
  prihodCorrectionsAdditions: Prisma.Decimal;
  brand: { name: string };
  location: { name: string } | null;
}): PeriodView {
  const fees = otherFeesGross({
    rashodTransactionFeeGross: decimal(row.rashodTransactionFeeGross),
    rashodMarketingAdsGross: decimal(row.rashodMarketingAdsGross),
    rashodEquipmentTabletGross: decimal(row.rashodEquipmentTabletGross),
    rashodAdditionalFeesGross: decimal(row.rashodAdditionalFeesGross),
    rashodMerchantCreditsGross: decimal(row.rashodMerchantCreditsGross),
  });
  return {
    id: row.id,
    brandId: row.brandId,
    brandName: row.brand.name,
    brandWolt: row.brandWolt,
    locationName: row.location?.name ?? null,
    periodKey: row.periodKey,
    periodFrom: isoDate(row.periodFrom) ?? "",
    periodTo: isoDate(row.periodTo) ?? "",
    month: row.month,
    grossSales: decimal(row.grossSales),
    grossSalesNet: decimal(row.grossSalesNet),
    grossSalesVat: decimal(row.grossSalesVat),
    payoutCorrections: decimal(row.payoutCorrections),
    correctionsAdditionsGross: decimal(row.correctionsAdditionsGross),
    correctionsDeductionsGross: decimal(row.correctionsDeductionsGross),
    woltInvoiceDeducted: decimal(row.woltInvoiceDeducted),
    netPayout: decimal(row.netPayout),
    commissionNet: decimal(row.commissionNet),
    commissionVat: decimal(row.commissionVat),
    commissionGross: decimal(row.commissionGross),
    commissionBaseGross: decimal(row.commissionBaseGross),
    otherFeesGross: fees,
    invoiceTotalGross: decimal(row.invoiceTotalGross),
    invoiceTotalNet: decimal(row.invoiceTotalNet),
    invoiceTotalVat: decimal(row.invoiceTotalVat),
    invoiceDocumentNumber: row.invoiceDocumentNumber,
    invoiceDocumentDate: isoDate(row.invoiceDocumentDate),
    invoiceDueDate: isoDate(row.invoiceDueDate),
    payoutDocumentDate: isoDate(row.payoutDocumentDate),
    salesDocumentNumber: row.salesDocumentNumber,
    salesDocumentDate: isoDate(row.salesDocumentDate),
    orderCount: row.orderCount,
    ordersWoltPlus: row.ordersWoltPlus,
    ordersPickup: row.ordersPickup,
    effectiveCommissionPct: decimal(row.effectiveCommissionPct),
    validationOk: row.validationOk,
    validationIssues: jsonIssues(row.validationIssues),
    prihodGrossSales: decimal(row.prihodGrossSales),
    prihodCorrectionsAdditions: decimal(row.prihodCorrectionsAdditions),
  };
}

export async function loadWoltFinance(actor: CurrentUser, filter: FinanceFilter): Promise<FinanceBundle> {
  assertReader(actor);
  const where = periodWhere(actor, filter);
  const [brands, periodRows, notices, gaps] = await Promise.all([
    loadBrands(actor),
    prisma.woltSettlementPeriod.findMany({
      where,
      include: {
        brand: { select: { name: true } },
        location: { select: { name: true } },
        invoiceLines: { orderBy: { lineNo: "asc" } },
        corrections: { orderBy: { sortOrder: "asc" } },
      },
      orderBy: [{ periodTo: "desc" }, { brandWolt: "asc" }],
    }),
    prisma.woltCommissionNotice.findMany({
      where: { companyId: actor.companyId },
      orderBy: [{ emailDate: "asc" }, { createdAt: "asc" }],
    }),
    prisma.woltSettlementGap.findMany({
      where: { companyId: actor.companyId },
      orderBy: [{ missingFrom: "asc" }, { brand: "asc" }],
    }),
  ]);
  const periods = periodRows.map(toPeriodView);
  const kpis = summarizeFinance(periodRows.map((row) => ({
    grossSales: decimal(row.grossSales),
    commissionNet: decimal(row.commissionNet),
    commissionVat: decimal(row.commissionVat),
    commissionGross: decimal(row.commissionGross),
    rashodTransactionFeeGross: decimal(row.rashodTransactionFeeGross),
    rashodMarketingAdsGross: decimal(row.rashodMarketingAdsGross),
    rashodEquipmentTabletGross: decimal(row.rashodEquipmentTabletGross),
    rashodAdditionalFeesGross: decimal(row.rashodAdditionalFeesGross),
    rashodMerchantCreditsGross: decimal(row.rashodMerchantCreditsGross),
    rashodWoltInvoiceTotalGross: decimal(row.rashodWoltInvoiceTotalGross) || decimal(row.invoiceTotalGross),
    payoutCorrections: decimal(row.payoutCorrections),
    correctionsAdditionsGross: decimal(row.correctionsAdditionsGross),
    correctionsDeductionsGross: decimal(row.correctionsDeductionsGross),
    netPayout: decimal(row.netPayout),
    orderCount: row.orderCount,
    ordersWoltPlus: row.ordersWoltPlus,
  })));
  const monthlyMap = new Map<string, MonthlyRow>();
  for (const period of periods) {
    const key = `${period.month}|${period.brandId}`;
    const current = monthlyMap.get(key) ?? {
      month: period.month,
      brandId: period.brandId,
      brandName: period.brandName,
      grossSales: 0,
      commissionNet: 0,
      commissionGross: 0,
      commissionPct: 0,
      otherFeesGross: 0,
      totalExpense: 0,
      netPayout: 0,
      orderCount: 0,
    };
    current.grossSales = roundMoney(current.grossSales + period.grossSales);
    current.commissionNet = roundMoney(current.commissionNet + period.commissionNet);
    current.commissionGross = roundMoney(current.commissionGross + period.commissionGross);
    current.otherFeesGross = roundMoney(current.otherFeesGross + period.otherFeesGross);
    current.totalExpense = roundMoney(current.totalExpense + period.invoiceTotalGross);
    current.netPayout = roundMoney(current.netPayout + period.netPayout);
    current.orderCount += period.orderCount;
    monthlyMap.set(key, current);
  }
  const monthly = [...monthlyMap.values()]
    .map((row) => ({
      ...row,
      commissionPct: row.grossSales === 0 ? 0 : roundMoney((row.commissionNet / row.grossSales) * 100),
    }))
    .sort((a, b) => a.month.localeCompare(b.month) || a.brandName.localeCompare(b.brandName, "hr"));
  const expenseLines: InvoiceLineView[] = [];
  const commissionLines: InvoiceLineView[] = [];
  const incomeCorrections: CorrectionView[] = [];
  for (const row of periodRows) {
    for (const line of row.invoiceLines) {
      const view: InvoiceLineView = {
        id: line.id,
        periodId: row.id,
        brandName: row.brand.name,
        periodFrom: isoDate(row.periodFrom) ?? "",
        periodTo: isoDate(row.periodTo) ?? "",
        invoiceDocumentNumber: row.invoiceDocumentNumber,
        lineNo: line.lineNo,
        section: line.section,
        kind: line.kind,
        kindLabel: kindLabel(line.kind),
        description: line.description,
        ratePct: decimalOrNull(line.ratePct),
        baseSalesGross: decimalOrNull(line.baseSalesGross),
        expectedNet: commissionCheck(decimalOrNull(line.baseSalesGross), decimalOrNull(line.ratePct), decimal(line.net)).expected,
        rateCheckOk: commissionCheck(decimalOrNull(line.baseSalesGross), decimalOrNull(line.ratePct), decimal(line.net)).ok,
        net: decimal(line.net),
        vatRatePct: decimal(line.vatRatePct),
        vat: decimal(line.vat),
        gross: decimal(line.gross),
      };
      expenseLines.push(view);
      if (COMMISSION_KINDS.has(line.kind)) commissionLines.push(view);
    }
    for (const correction of row.corrections) {
      incomeCorrections.push({
        id: correction.id,
        periodId: row.id,
        brandName: row.brand.name,
        periodFrom: isoDate(row.periodFrom) ?? "",
        periodTo: isoDate(row.periodTo) ?? "",
        description: correction.description,
        net: decimal(correction.net),
        vat: decimal(correction.vat),
        gross: decimal(correction.gross),
      });
    }
  }
  const lastImportedAt = periodRows.reduce<Date | null>((latest, row) => {
    if (!latest || row.importedAt > latest) return row.importedAt;
    return latest;
  }, null);
  return {
    filter,
    brands,
    kpis,
    monthly,
    periods,
    incomeCorrections,
    expenseLines,
    commissionLines,
    notices: notices.map((notice) => ({
      id: notice.id,
      gmailMessageId: notice.gmailMessageId,
      emailDate: notice.emailDate ? notice.emailDate.toISOString() : null,
      subject: notice.subject,
      venue: notice.venue,
      menuItem: notice.menuItem,
      rateFromPct: decimalOrNull(notice.rateFromPct),
      rateToPct: decimalOrNull(notice.rateToPct),
      effectiveFromText: notice.effectiveFromText,
      woltPlusChange: notice.woltPlusChange,
      text: notice.text,
    })),
    gaps: gaps.map((gap) => ({
      id: gap.id,
      brandWolt: gap.brandWolt,
      brand: gap.brand,
      missingFrom: isoDate(gap.missingFrom) ?? "",
      missingTo: isoDate(gap.missingTo) ?? "",
    })),
    lastImportedAt: lastImportedAt ? lastImportedAt.toISOString() : null,
  };
}

export async function loadWoltFinanceOrders(
  actor: CurrentUser,
  input: { periodId: string; page?: number; pageSize?: number },
): Promise<{ orders: OrderView[]; total: number; page: number; pageSize: number; period: PeriodView | null }> {
  assertReader(actor);
  const pageSize = Math.min(Math.max(input.pageSize ?? WOLT_ORDER_PAGE_SIZE, 1), 200);
  const page = Math.max(input.page ?? 1, 1);
  const period = await prisma.woltSettlementPeriod.findFirst({
    where: { id: input.periodId, companyId: actor.companyId, brand: brandScope(actor) },
    include: { brand: { select: { name: true } }, location: { select: { name: true } } },
  });
  if (!period) throw new WoltFinanceError("Razdoblje nije pronađeno.");
  const [total, rows] = await Promise.all([
    prisma.woltOrder.count({ where: { periodId: period.id } }),
    prisma.woltOrder.findMany({
      where: { periodId: period.id },
      orderBy: [{ seq: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return {
    total,
    page,
    pageSize,
    period: toPeriodView(period),
    orders: rows.map((order) => ({
      id: order.id,
      periodId: order.periodId,
      brandName: period.brand.name,
      orderDate: isoDate(order.orderDate) ?? "",
      orderTime: order.orderTime,
      seq: order.seq,
      woltPlus: order.woltPlus,
      woltOrderId: order.woltOrderId,
      valueGross: decimal(order.valueGross),
      valueNet: decimal(order.valueNet),
      deliveryType: order.deliveryType,
    })),
  };
}

export async function loadWoltFinancePeriod(actor: CurrentUser, periodId: string) {
  assertReader(actor);
  const period = await prisma.woltSettlementPeriod.findFirst({
    where: { id: periodId, companyId: actor.companyId, brand: brandScope(actor) },
    include: {
      brand: { select: { name: true } },
      location: { select: { name: true } },
      invoiceLines: { orderBy: { lineNo: "asc" } },
      corrections: { orderBy: { sortOrder: "asc" } },
    },
  });
  if (!period) throw new WoltFinanceError("Razdoblje nije pronađeno.");
  const orders = await loadWoltFinanceOrders(actor, { periodId, page: 1, pageSize: WOLT_ORDER_PAGE_SIZE });
  return {
    period: toPeriodView(period),
    lines: period.invoiceLines.map((line) => ({
      id: line.id,
      periodId: period.id,
      brandName: period.brand.name,
      periodFrom: isoDate(period.periodFrom) ?? "",
      periodTo: isoDate(period.periodTo) ?? "",
      invoiceDocumentNumber: period.invoiceDocumentNumber,
      lineNo: line.lineNo,
      section: line.section,
      kind: line.kind,
      kindLabel: kindLabel(line.kind),
      description: line.description,
      ratePct: decimalOrNull(line.ratePct),
      baseSalesGross: decimalOrNull(line.baseSalesGross),
      expectedNet: commissionCheck(decimalOrNull(line.baseSalesGross), decimalOrNull(line.ratePct), decimal(line.net)).expected,
      rateCheckOk: commissionCheck(decimalOrNull(line.baseSalesGross), decimalOrNull(line.ratePct), decimal(line.net)).ok,
      net: decimal(line.net),
      vatRatePct: decimal(line.vatRatePct),
      vat: decimal(line.vat),
      gross: decimal(line.gross),
    })),
    corrections: period.corrections.map((correction) => ({
      id: correction.id,
      periodId: period.id,
      brandName: period.brand.name,
      periodFrom: isoDate(period.periodFrom) ?? "",
      periodTo: isoDate(period.periodTo) ?? "",
      description: correction.description,
      net: decimal(correction.net),
      vat: decimal(correction.vat),
      gross: decimal(correction.gross),
    })),
    orders: orders.orders,
    orderTotal: orders.total,
  };
}

async function resolveBrand(companyId: string, period: ParsedPeriod) {
  const brands = await prisma.woltBrand.findMany({
    where: { companyId },
    include: { location: { select: { id: true, name: true } } },
  });
  const wanted = foldBrand(period.brandName);
  const match = brands.find((brand) => foldBrand(brand.name) === wanted)
    ?? brands.find((brand) => foldBrand(mapWoltBrandName(brand.name, brand.name) ?? "") === wanted);
  if (!match) throw new WoltFinanceError(`Wolt brend „${period.brandName}” nije pronađen. Najprije postavite brendove u Wolt modulu.`);
  return match;
}

function periodData(companyId: string, brand: { id: string; locationId: string }, period: ParsedPeriod) {
  return {
    companyId,
    brandId: brand.id,
    locationId: brand.locationId,
    periodKey: period.periodKey,
    brandWolt: period.brandWolt,
    month: period.month,
    currency: period.currency,
    periodFrom: utcDate(period.periodFrom),
    periodTo: utcDate(period.periodTo),
    payoutDocumentDate: period.payoutDocumentDate ? utcDate(period.payoutDocumentDate) : null,
    grossSalesBeforeMerchantDiscounts: money(period.grossSalesBeforeMerchantDiscounts),
    merchantDiscountsGross: money(period.merchantDiscountsGross),
    merchantDiscountsNet: money(period.merchantDiscountsNet),
    grossSales: money(period.grossSales),
    grossSalesNet: money(period.grossSalesNet),
    grossSalesVat: money(period.grossSalesVat),
    payoutCorrections: money(period.payoutCorrections),
    correctionsAdditionsGross: money(period.correctionsAdditionsGross),
    correctionsDeductionsGross: money(period.correctionsDeductionsGross),
    woltInvoiceDeducted: money(period.woltInvoiceDeducted),
    netPayout: money(period.netPayout),
    payoutGmailMessageIds: jsonValue(period.payoutGmailMessageIds),
    payoutAttachments: jsonValue(period.payoutAttachments),
    invoiceDocumentNumber: period.invoiceDocumentNumber,
    invoiceDocumentDate: period.invoiceDocumentDate ? utcDate(period.invoiceDocumentDate) : null,
    invoiceDueDate: period.invoiceDueDate ? utcDate(period.invoiceDueDate) : null,
    invoicePaymentMethod: period.invoicePaymentMethod,
    invoiceTotalNet: money(period.invoiceTotalNet),
    invoiceTotalVat: money(period.invoiceTotalVat),
    invoiceTotalGross: money(period.invoiceTotalGross),
    commissionNet: money(period.commissionNet),
    commissionVat: money(period.commissionVat),
    commissionGross: money(period.commissionGross),
    commissionBaseGross: money(period.commissionBaseGross),
    transactionFeeNet: money(period.transactionFeeNet),
    transactionFeeVat: money(period.transactionFeeVat),
    transactionFeeGross: money(period.transactionFeeGross),
    marketingAdsNet: money(period.marketingAdsNet),
    marketingAdsVat: money(period.marketingAdsVat),
    marketingAdsGross: money(period.marketingAdsGross),
    equipmentTabletNet: money(period.equipmentTabletNet),
    equipmentTabletVat: money(period.equipmentTabletVat),
    equipmentTabletGross: money(period.equipmentTabletGross),
    additionalFeesNet: money(period.additionalFeesNet),
    additionalFeesVat: money(period.additionalFeesVat),
    additionalFeesGross: money(period.additionalFeesGross),
    merchantCreditsNet: money(period.merchantCreditsNet),
    merchantCreditsVat: money(period.merchantCreditsVat),
    merchantCreditsGross: money(period.merchantCreditsGross),
    otherItemsNet: money(period.otherItemsNet),
    otherItemsGross: money(period.otherItemsGross),
    invoiceGmailMessageIds: jsonValue(period.invoiceGmailMessageIds),
    invoiceAttachments: jsonValue(period.invoiceAttachments),
    salesDocumentNumber: period.salesDocumentNumber,
    salesDocumentDate: period.salesDocumentDate ? utcDate(period.salesDocumentDate) : null,
    salesTotalGross: money(period.salesTotalGross),
    salesTotalNet: money(period.salesTotalNet),
    orderCount: period.orderCount,
    ordersWoltPlus: period.ordersWoltPlus,
    ordersPickup: period.ordersPickup,
    vatSummary: jsonValue(period.vatSummary),
    adjustmentSections: jsonValue(period.adjustmentSections),
    prihodGrossSales: money(period.prihodGrossSales),
    prihodCorrectionsAdditions: money(period.prihodCorrectionsAdditions),
    rashodCommissionNet: money(period.rashodCommissionNet),
    rashodCommissionGross: money(period.rashodCommissionGross),
    rashodTransactionFeeGross: money(period.rashodTransactionFeeGross),
    rashodMarketingAdsGross: money(period.rashodMarketingAdsGross),
    rashodEquipmentTabletGross: money(period.rashodEquipmentTabletGross),
    rashodAdditionalFeesGross: money(period.rashodAdditionalFeesGross),
    rashodMerchantCreditsGross: money(period.rashodMerchantCreditsGross),
    rashodCorrectionsDeductions: money(period.rashodCorrectionsDeductions),
    rashodWoltInvoiceTotalGross: money(period.rashodWoltInvoiceTotalGross),
    effectiveCommissionPct: pctString(period.effectiveCommissionPct) ?? "0",
    validationOk: period.validationOk,
    validationIssues: jsonValue(period.validationIssues),
    validationFormula: period.validationFormula,
    sourceGmailMessageIds: jsonValue(period.sourceGmailMessageIds),
    importedAt: new Date(),
  };
}

export async function importWoltFinance(
  actor: CurrentUser,
  input: { periods: ParsedPeriod[]; notices: ParsedNotice[]; gaps: ParsedGap[] },
) {
  assertImporter(actor);
  let created = 0;
  let updated = 0;
  let lines = 0;
  let orders = 0;
  let corrections = 0;
  for (const period of input.periods) {
    const brand = await resolveBrand(actor.companyId, period);
    await prisma.$transaction(async (tx) => {
      const existing = await tx.woltSettlementPeriod.findUnique({
        where: {
          brandId_periodFrom_periodTo: {
            brandId: brand.id,
            periodFrom: utcDate(period.periodFrom),
            periodTo: utcDate(period.periodTo),
          },
        },
        select: { id: true },
      });
      const data = periodData(actor.companyId, brand, period);
      const saved = existing
        ? await tx.woltSettlementPeriod.update({ where: { id: existing.id }, data })
        : await tx.woltSettlementPeriod.create({ data });
      if (existing) updated += 1;
      else created += 1;
      await tx.woltInvoiceLine.deleteMany({ where: { periodId: saved.id } });
      await tx.woltPayoutCorrection.deleteMany({ where: { periodId: saved.id } });
      await tx.woltOrder.deleteMany({ where: { periodId: saved.id } });
      if (period.lines.length) {
        await tx.woltInvoiceLine.createMany({
          data: period.lines.map((line) => ({
            periodId: saved.id,
            lineNo: line.lineNo,
            section: line.section,
            kind: line.kind,
            description: line.description,
            ratePct: pctString(line.ratePct),
            baseSalesGross: line.baseSalesGross === null ? null : money(line.baseSalesGross),
            net: money(line.net),
            vatRatePct: money(line.vatRatePct || 25),
            vat: money(line.vat),
            gross: money(line.gross),
          })),
        });
        lines += period.lines.length;
      }
      if (period.corrections.length) {
        await tx.woltPayoutCorrection.createMany({
          data: period.corrections.map((correction, index) => ({
            periodId: saved.id,
            sortOrder: index,
            description: correction.description,
            net: money(correction.net),
            vat: money(correction.vat),
            gross: money(correction.gross),
          })),
        });
        corrections += period.corrections.length;
      }
      if (period.orders.length) {
        await tx.woltOrder.createMany({
          data: period.orders.map((order) => ({
            periodId: saved.id,
            orderDate: utcDate(order.orderDate),
            orderTime: order.orderTime,
            seq: order.seq,
            woltPlus: order.woltPlus,
            woltOrderId: order.woltOrderId,
            valueGross: money(order.valueGross),
            valueNet: money(order.valueNet),
            deliveryType: order.deliveryType,
          })),
        });
        orders += period.orders.length;
      }
    });
  }
  let notices = 0;
  for (const notice of input.notices) {
    await prisma.woltCommissionNotice.upsert({
      where: { companyId_gmailMessageId: { companyId: actor.companyId, gmailMessageId: notice.gmailMessageId } },
      create: {
        companyId: actor.companyId,
        gmailMessageId: notice.gmailMessageId,
        emailDate: notice.emailDate,
        subject: notice.subject,
        venue: notice.venue,
        menuItem: notice.menuItem,
        rateFromPct: pctString(notice.rateFromPct),
        rateToPct: pctString(notice.rateToPct),
        effectiveFromText: notice.effectiveFromText,
        woltPlusChange: notice.woltPlusChange,
        text: notice.text,
      },
      update: {
        emailDate: notice.emailDate,
        subject: notice.subject,
        venue: notice.venue,
        menuItem: notice.menuItem,
        rateFromPct: pctString(notice.rateFromPct),
        rateToPct: pctString(notice.rateToPct),
        effectiveFromText: notice.effectiveFromText,
        woltPlusChange: notice.woltPlusChange,
        text: notice.text,
      },
    });
    notices += 1;
  }
  let gaps = 0;
  for (const gap of input.gaps) {
    await prisma.woltSettlementGap.upsert({
      where: {
        companyId_brandWolt_missingFrom_missingTo: {
          companyId: actor.companyId,
          brandWolt: gap.brandWolt,
          missingFrom: utcDate(gap.missingFrom),
          missingTo: utcDate(gap.missingTo),
        },
      },
      create: {
        companyId: actor.companyId,
        brandWolt: gap.brandWolt,
        brand: gap.brand,
        missingFrom: utcDate(gap.missingFrom),
        missingTo: utcDate(gap.missingTo),
      },
      update: { brand: gap.brand },
    });
    gaps += 1;
  }
  await writeAudit(
    actor,
    "IMPORT",
    "WoltSettlementPeriod",
    actor.companyId,
    `Uvoz Wolt financija: ${created} novih, ${updated} ažuriranih razdoblja`,
  );
  return { created, updated, periods: created + updated, lines, orders, corrections, notices, gaps };
}

function hrDate(iso: string | null): string {
  return iso ? formatIsoHr(iso) : "";
}

export async function exportWoltFinance(actor: CurrentUser, filter: FinanceFilter) {
  const bundle = await loadWoltFinance(actor, filter);
  const pregled: (string | number)[][] = [[
    "Mjesec", "Brend", "Bruto prodaja s PDV-om (€)", "Provizija bez PDV-a (€)", "Provizija s PDV-om (€)",
    "Efektivna provizija (%)", "Ostale naknade (€)", "Ukupni rashod Wolt (€)", "Neto isplata (€)", "Narudžbe",
  ]];
  for (const row of bundle.monthly) {
    pregled.push([
      monthLabel(row.month),
      row.brandName,
      formatHrMoney(row.grossSales),
      formatHrMoney(row.commissionNet),
      formatHrMoney(row.commissionGross),
      formatHrMoney(row.commissionPct),
      formatHrMoney(row.otherFeesGross),
      formatHrMoney(row.totalExpense),
      formatHrMoney(row.netPayout),
      row.orderCount,
    ]);
  }
  pregled.push([
    "UKUPNO",
    "",
    formatHrMoney(bundle.kpis.grossSales),
    formatHrMoney(bundle.kpis.commissionNet),
    formatHrMoney(bundle.kpis.commissionGross),
    formatHrMoney(bundle.kpis.effectiveCommissionPct),
    formatHrMoney(bundle.kpis.otherFeesGross),
    formatHrMoney(bundle.kpis.woltInvoiceTotalGross),
    formatHrMoney(bundle.kpis.netPayout),
    bundle.kpis.orderCount,
  ]);

  const prihodi: (string | number)[][] = [[
    "Brend", "Od", "Do", "Bruto prodaja s PDV-om (€)", "Prodaja bez PDV-a (€)", "PDV prodaje (€)",
    "Ispravci + (€)", "Ispravci ukupno (€)", "Neto isplata (€)",
  ]];
  for (const period of bundle.periods) {
    prihodi.push([
      period.brandName,
      hrDate(period.periodFrom),
      hrDate(period.periodTo),
      formatHrMoney(period.grossSales),
      formatHrMoney(period.grossSalesNet),
      formatHrMoney(period.grossSalesVat),
      formatHrMoney(period.correctionsAdditionsGross),
      formatHrMoney(period.payoutCorrections),
      formatHrMoney(period.netPayout),
    ]);
  }

  const rashodi: (string | number)[][] = [[
    "Brend", "Od", "Do", "Račun", "R.br.", "Vrsta", "Opis", "Neto (€)", "PDV 25 % pretporez (€)", "Bruto (€)",
  ]];
  for (const line of bundle.expenseLines) {
    rashodi.push([
      line.brandName,
      hrDate(line.periodFrom),
      hrDate(line.periodTo),
      line.invoiceDocumentNumber ?? "",
      line.lineNo,
      line.kindLabel,
      line.description ?? "",
      formatHrMoney(line.net),
      formatHrMoney(line.vat),
      formatHrMoney(line.gross),
    ]);
  }

  const provizija: (string | number)[][] = [[
    "Brend", "Od", "Do", "Vrsta", "Stopa (%)", "Osnovica bruto (€)", "Očekivano neto (€)", "Provizija neto (€)", "Provjera",
  ]];
  for (const line of bundle.commissionLines) {
    provizija.push([
      line.brandName,
      hrDate(line.periodFrom),
      hrDate(line.periodTo),
      line.kindLabel,
      line.ratePct === null ? "" : formatHrMoney(line.ratePct),
      line.baseSalesGross === null ? "" : formatHrMoney(line.baseSalesGross),
      line.expectedNet === null ? "" : formatHrMoney(line.expectedNet),
      formatHrMoney(line.net),
      line.rateCheckOk ? "OK" : "Odstupanje",
    ]);
  }

  const isplate: (string | number)[][] = [[
    "Brend", "Od", "Do", "Bruto prodaja (€)", "Ispravci (€)", "Odbitak Wolt računa (€)", "Neto isplata (€)", "Provjera",
  ]];
  for (const period of bundle.periods) {
    isplate.push([
      period.brandName,
      hrDate(period.periodFrom),
      hrDate(period.periodTo),
      formatHrMoney(period.grossSales),
      formatHrMoney(period.payoutCorrections),
      formatHrMoney(period.woltInvoiceDeducted),
      formatHrMoney(period.netPayout),
      period.validationOk ? "OK" : "Odstupanje",
    ]);
  }

  const dokumenti: (string | number)[][] = [[
    "Brend", "Od", "Do", "Račun broj", "Račun datum", "Dospijeće", "Izvješće o uplati", "Izvješće o prodaji", "Prodaja datum",
  ]];
  for (const period of bundle.periods) {
    dokumenti.push([
      period.brandName,
      hrDate(period.periodFrom),
      hrDate(period.periodTo),
      period.invoiceDocumentNumber ?? "",
      hrDate(period.invoiceDocumentDate),
      hrDate(period.invoiceDueDate),
      hrDate(period.payoutDocumentDate),
      period.salesDocumentNumber ?? "",
      hrDate(period.salesDocumentDate),
    ]);
  }

  return {
    fileName: `wolt-financije-${filter.from}-${filter.to}.xlsx`,
    bytes: buildXlsx([
      { name: "Pregled", rows: pregled },
      { name: "Prihodi", rows: prihodi },
      { name: "Rashodi", rows: rashodi },
      { name: "Provizija", rows: provizija },
      { name: "Isplate", rows: isplate },
      { name: "Dokumenti", rows: dokumenti },
    ]),
  };
}
