import { formatEur, formatIsoHr, moneyString, parseIsoDate, utcDate } from "@/lib/wolt-rules";

export { formatEur, formatIsoHr, moneyString };

export const WOLT_FINANCE_UNAUTH = "Prijava je obavezna.";
export const WOLT_FINANCE_FORBIDDEN = "Nemate ovlast za Wolt financije.";
export const WOLT_FINANCE_IMPORT_FORBIDDEN = "Uvoz Wolt financija rade vlasnik i administrator.";
export const WOLT_FINANCE_MAX_PERIODS = 8;
export const WOLT_FINANCE_RECOMMENDED_BATCH = 5;
export const WOLT_FINANCE_MAX_BYTES = 4 * 1024 * 1024;
export const WOLT_FINANCE_MAX_RANGE_DAYS = 800;
export const WOLT_ORDER_PAGE_SIZE = 50;
export const WOLT_INVOICE_VAT_PCT = 25;
export const WOLT_SALES_VAT_NOTE = "Bruto prodaja je s PDV-om. Prodajni PDV je većinom 13 %. PDV 25 % na Woltovu računu je pretporez.";

export const WOLT_BRAND_MAP: Record<string, string> = {
  "zap kitchen": "Zap Kitchen and Bar",
  "zap kitchen and bar": "Zap Kitchen and Bar",
  "zap street food": "Zap Street Food",
  "zap pancakes": "Zapalačinke",
  "zapalačinke": "Zapalačinke",
  zapalacinke: "Zapalačinke",
};

export const WOLT_INVOICE_KINDS = [
  "commission_delivery",
  "commission_woltplus_delivery",
  "commission_pickup",
  "commission_on_additions",
  "transaction_fee",
  "additional_fee",
  "marketing_ads",
  "equipment_tablet",
  "merchant_credits",
  "other_item",
] as const;

export type WoltInvoiceKind = (typeof WOLT_INVOICE_KINDS)[number];

export const WOLT_KIND_LABELS: Record<string, string> = {
  commission_delivery: "Provizija dostava",
  commission_woltplus_delivery: "Provizija Wolt+ dostava",
  commission_pickup: "Provizija preuzimanje",
  commission_on_additions: "Provizija na dodatke",
  transaction_fee: "Transakcijska naknada",
  additional_fee: "Dodatna naknada",
  marketing_ads: "Marketing / oglasi",
  equipment_tablet: "Oprema / tablet",
  merchant_credits: "Krediti trgovca",
  other_item: "Ostalo",
};

export const COMMISSION_KINDS = new Set([
  "commission_delivery",
  "commission_woltplus_delivery",
  "commission_pickup",
  "commission_on_additions",
]);

export const MONTH_LABELS_HR = [
  "Siječanj", "Veljača", "Ožujak", "Travanj", "Svibanj", "Lipanj",
  "Srpanj", "Kolovoz", "Rujan", "Listopad", "Studeni", "Prosinac",
] as const;

export type FinanceFilter = {
  from: string;
  to: string;
  brandId?: string;
  preset: "month" | "year" | "custom";
  year: number;
  month: number;
};

export type ParsedInvoiceLine = {
  lineNo: number;
  section: string | null;
  kind: string;
  description: string | null;
  ratePct: number | null;
  baseSalesGross: number | null;
  net: number;
  vatRatePct: number;
  vat: number;
  gross: number;
};

export type ParsedCorrection = {
  description: string | null;
  net: number;
  vat: number;
  gross: number;
};

export type ParsedOrder = {
  orderDate: string;
  orderTime: string | null;
  seq: number;
  woltPlus: boolean;
  woltOrderId: string | null;
  valueGross: number;
  valueNet: number;
  deliveryType: string | null;
};

export type ParsedPeriod = {
  periodKey: string;
  brandWolt: string;
  brandName: string;
  locationName: string | null;
  periodFrom: string;
  periodTo: string;
  month: string;
  currency: string;
  payoutDocumentDate: string | null;
  grossSalesBeforeMerchantDiscounts: number;
  merchantDiscountsGross: number;
  merchantDiscountsNet: number;
  grossSales: number;
  grossSalesNet: number;
  grossSalesVat: number;
  payoutCorrections: number;
  correctionsAdditionsGross: number;
  correctionsDeductionsGross: number;
  woltInvoiceDeducted: number;
  netPayout: number;
  payoutGmailMessageIds: unknown;
  payoutAttachments: unknown;
  invoiceDocumentNumber: string | null;
  invoiceDocumentDate: string | null;
  invoiceDueDate: string | null;
  invoicePaymentMethod: string | null;
  invoiceTotalNet: number;
  invoiceTotalVat: number;
  invoiceTotalGross: number;
  commissionNet: number;
  commissionVat: number;
  commissionGross: number;
  commissionBaseGross: number;
  transactionFeeNet: number;
  transactionFeeVat: number;
  transactionFeeGross: number;
  marketingAdsNet: number;
  marketingAdsVat: number;
  marketingAdsGross: number;
  equipmentTabletNet: number;
  equipmentTabletVat: number;
  equipmentTabletGross: number;
  additionalFeesNet: number;
  additionalFeesVat: number;
  additionalFeesGross: number;
  merchantCreditsNet: number;
  merchantCreditsVat: number;
  merchantCreditsGross: number;
  otherItemsNet: number;
  otherItemsGross: number;
  invoiceGmailMessageIds: unknown;
  invoiceAttachments: unknown;
  salesDocumentNumber: string | null;
  salesDocumentDate: string | null;
  salesTotalGross: number;
  salesTotalNet: number;
  orderCount: number;
  ordersWoltPlus: number;
  ordersPickup: number;
  vatSummary: unknown;
  adjustmentSections: unknown;
  prihodGrossSales: number;
  prihodCorrectionsAdditions: number;
  rashodCommissionNet: number;
  rashodCommissionGross: number;
  rashodTransactionFeeGross: number;
  rashodMarketingAdsGross: number;
  rashodEquipmentTabletGross: number;
  rashodAdditionalFeesGross: number;
  rashodMerchantCreditsGross: number;
  rashodCorrectionsDeductions: number;
  rashodWoltInvoiceTotalGross: number;
  effectiveCommissionPct: number;
  validationOk: boolean;
  validationIssues: string[];
  validationFormula: string;
  sourceGmailMessageIds: unknown;
  lines: ParsedInvoiceLine[];
  corrections: ParsedCorrection[];
  orders: ParsedOrder[];
};

export type ParsedNotice = {
  gmailMessageId: string;
  emailDate: Date | null;
  subject: string | null;
  venue: string | null;
  menuItem: string | null;
  rateFromPct: number | null;
  rateToPct: number | null;
  effectiveFromText: string | null;
  woltPlusChange: string | null;
  text: string | null;
};

export type ParsedGap = {
  brandWolt: string;
  brand: string;
  missingFrom: string;
  missingTo: string;
};

export type FinanceKpis = {
  grossSales: number;
  commissionNet: number;
  commissionVat: number;
  commissionGross: number;
  effectiveCommissionPct: number;
  otherFeesGross: number;
  woltInvoiceTotalGross: number;
  correctionsNet: number;
  correctionsAdditions: number;
  correctionsDeductions: number;
  netPayout: number;
  orderCount: number;
  averageOrder: number;
  woltPlusSharePct: number;
  ordersWoltPlus: number;
};

export type MonthlyRow = {
  month: string;
  brandId: string;
  brandName: string;
  grossSales: number;
  commissionNet: number;
  commissionGross: number;
  commissionPct: number;
  otherFeesGross: number;
  totalExpense: number;
  netPayout: number;
  orderCount: number;
};

export type FinanceBrandOption = { id: string; name: string; locationId: string; locationName: string };

export type PeriodView = {
  id: string;
  brandId: string;
  brandName: string;
  brandWolt: string;
  locationName: string | null;
  periodKey: string;
  periodFrom: string;
  periodTo: string;
  month: string;
  grossSales: number;
  grossSalesNet: number;
  grossSalesVat: number;
  payoutCorrections: number;
  correctionsAdditionsGross: number;
  correctionsDeductionsGross: number;
  woltInvoiceDeducted: number;
  netPayout: number;
  commissionNet: number;
  commissionVat: number;
  commissionGross: number;
  commissionBaseGross: number;
  otherFeesGross: number;
  invoiceTotalGross: number;
  invoiceTotalNet: number;
  invoiceTotalVat: number;
  invoiceDocumentNumber: string | null;
  invoiceDocumentDate: string | null;
  invoiceDueDate: string | null;
  payoutDocumentDate: string | null;
  salesDocumentNumber: string | null;
  salesDocumentDate: string | null;
  orderCount: number;
  ordersWoltPlus: number;
  ordersPickup: number;
  effectiveCommissionPct: number;
  validationOk: boolean;
  validationIssues: string[];
  prihodGrossSales: number;
  prihodCorrectionsAdditions: number;
};

export type InvoiceLineView = {
  id: string;
  periodId: string;
  brandName: string;
  periodFrom: string;
  periodTo: string;
  invoiceDocumentNumber: string | null;
  lineNo: number;
  section: string | null;
  kind: string;
  kindLabel: string;
  description: string | null;
  ratePct: number | null;
  baseSalesGross: number | null;
  expectedNet: number | null;
  rateCheckOk: boolean;
  net: number;
  vatRatePct: number;
  vat: number;
  gross: number;
};

export type CorrectionView = {
  id: string;
  periodId: string;
  brandName: string;
  periodFrom: string;
  periodTo: string;
  description: string | null;
  net: number;
  vat: number;
  gross: number;
};

export type OrderView = {
  id: string;
  periodId: string;
  brandName: string;
  orderDate: string;
  orderTime: string | null;
  seq: number;
  woltPlus: boolean;
  woltOrderId: string | null;
  valueGross: number;
  valueNet: number;
  deliveryType: string | null;
};

export type NoticeView = {
  id: string;
  gmailMessageId: string;
  emailDate: string | null;
  subject: string | null;
  venue: string | null;
  menuItem: string | null;
  rateFromPct: number | null;
  rateToPct: number | null;
  effectiveFromText: string | null;
  woltPlusChange: string | null;
  text: string | null;
};

export type GapView = {
  id: string;
  brandWolt: string;
  brand: string;
  missingFrom: string;
  missingTo: string;
};

export type FinanceBundle = {
  filter: FinanceFilter;
  brands: FinanceBrandOption[];
  kpis: FinanceKpis;
  monthly: MonthlyRow[];
  periods: PeriodView[];
  incomeCorrections: CorrectionView[];
  expenseLines: InvoiceLineView[];
  commissionLines: InvoiceLineView[];
  notices: NoticeView[];
  gaps: GapView[];
  lastImportedAt: string | null;
};

function readObject(input: unknown): Record<string, unknown> | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  return input as Record<string, unknown>;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function roundPct(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function parseSignedMoney(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || Math.abs(value) > 99_999_999.99) return fallback;
    return roundMoney(value);
  }
  if (typeof value !== "string") return fallback;
  let trimmed = value.trim().replace(/\s/g, "").replace("€", "");
  if (!trimmed) return fallback;
  if (trimmed.includes(",") && trimmed.includes(".")) trimmed = trimmed.replaceAll(".", "").replace(",", ".");
  else trimmed = trimmed.replace(",", ".");
  if (!/^-?\d{1,8}(\.\d{1,4})?$/.test(trimmed)) return fallback;
  const amount = Number(trimmed);
  if (!Number.isFinite(amount) || Math.abs(amount) > 99_999_999.99) return fallback;
  return roundMoney(amount);
}

export function parseOptionalMoney(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  return parseSignedMoney(value, 0);
}

export function parsePct(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || Math.abs(value) > 1000) return null;
    return roundPct(value);
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s/g, "").replace("%", "").replace(",", ".");
  if (!/^-?\d{1,4}(\.\d{1,4})?$/.test(trimmed)) return null;
  const amount = Number(trimmed);
  if (!Number.isFinite(amount) || Math.abs(amount) > 1000) return null;
  return roundPct(amount);
}

export function parseIntSafe(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) return Number(value.trim());
  return fallback;
}

export function parseBool(value: unknown): boolean {
  return value === true || value === "true" || value === 1 || value === "1";
}

export function parseText(value: unknown, max = 500): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" && typeof value !== "number") return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

export function parseFinanceDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const iso = trimmed.slice(0, 10);
  return parseIsoDate(iso);
}

export function parseDateTime(value: unknown): Date | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function foldBrand(value: string): string {
  return value.trim().toLocaleLowerCase("hr-HR").replace(/\s+/g, " ");
}

export function mapWoltBrandName(brandWolt?: unknown, brand?: unknown): string | null {
  const candidates = [brand, brandWolt].filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  for (const candidate of candidates) {
    const mapped = WOLT_BRAND_MAP[foldBrand(candidate)];
    if (mapped) return mapped;
  }
  const fallback = parseText(brand, 80) ?? parseText(brandWolt, 80);
  return fallback;
}

export function monthFromPeriodTo(periodTo: string, month?: unknown): string {
  if (typeof month === "string" && /^\d{4}-\d{2}$/.test(month)) return month;
  return periodTo.slice(0, 7);
}

export function payoutFormula(grossSales: number, payoutCorrections: number, woltInvoiceDeducted: number): number {
  return roundMoney(grossSales + payoutCorrections + woltInvoiceDeducted);
}

export function payoutMatches(netPayout: number, grossSales: number, payoutCorrections: number, woltInvoiceDeducted: number): boolean {
  return Math.abs(roundMoney(netPayout) - payoutFormula(grossSales, payoutCorrections, woltInvoiceDeducted)) < 0.015;
}

export function commissionCheck(baseSalesGross: number | null, ratePct: number | null, net: number): { expected: number | null; ok: boolean } {
  if (baseSalesGross === null || ratePct === null) return { expected: null, ok: true };
  const expected = roundMoney((baseSalesGross * ratePct) / 100);
  return { expected, ok: Math.abs(expected - roundMoney(net)) < 0.05 };
}

export function otherFeesGross(period: {
  rashodTransactionFeeGross: number;
  rashodMarketingAdsGross: number;
  rashodEquipmentTabletGross: number;
  rashodAdditionalFeesGross: number;
  rashodMerchantCreditsGross: number;
}): number {
  return roundMoney(
    period.rashodTransactionFeeGross
    + period.rashodMarketingAdsGross
    + period.rashodEquipmentTabletGross
    + period.rashodAdditionalFeesGross
    + period.rashodMerchantCreditsGross,
  );
}

export function summarizeFinance(periods: Array<{
  grossSales: number;
  commissionNet: number;
  commissionVat: number;
  commissionGross: number;
  rashodTransactionFeeGross: number;
  rashodMarketingAdsGross: number;
  rashodEquipmentTabletGross: number;
  rashodAdditionalFeesGross: number;
  rashodMerchantCreditsGross: number;
  rashodWoltInvoiceTotalGross: number;
  payoutCorrections: number;
  correctionsAdditionsGross: number;
  correctionsDeductionsGross: number;
  netPayout: number;
  orderCount: number;
  ordersWoltPlus: number;
}>): FinanceKpis {
  let grossSales = 0;
  let commissionNet = 0;
  let commissionVat = 0;
  let commissionGross = 0;
  let otherFees = 0;
  let invoice = 0;
  let corrections = 0;
  let additions = 0;
  let deductions = 0;
  let netPayout = 0;
  let orderCount = 0;
  let ordersWoltPlus = 0;
  for (const period of periods) {
    grossSales += period.grossSales;
    commissionNet += period.commissionNet;
    commissionVat += period.commissionVat;
    commissionGross += period.commissionGross;
    otherFees += otherFeesGross(period);
    invoice += period.rashodWoltInvoiceTotalGross;
    corrections += period.payoutCorrections;
    additions += period.correctionsAdditionsGross;
    deductions += period.correctionsDeductionsGross;
    netPayout += period.netPayout;
    orderCount += period.orderCount;
    ordersWoltPlus += period.ordersWoltPlus;
  }
  grossSales = roundMoney(grossSales);
  commissionNet = roundMoney(commissionNet);
  return {
    grossSales,
    commissionNet,
    commissionVat: roundMoney(commissionVat),
    commissionGross: roundMoney(commissionGross),
    effectiveCommissionPct: grossSales === 0 ? 0 : roundMoney((commissionNet / grossSales) * 100),
    otherFeesGross: roundMoney(otherFees),
    woltInvoiceTotalGross: roundMoney(invoice),
    correctionsNet: roundMoney(corrections),
    correctionsAdditions: roundMoney(additions),
    correctionsDeductions: roundMoney(deductions),
    netPayout: roundMoney(netPayout),
    orderCount,
    averageOrder: orderCount > 0 ? roundMoney(grossSales / orderCount) : 0,
    woltPlusSharePct: orderCount > 0 ? roundMoney((ordersWoltPlus / orderCount) * 100) : 0,
    ordersWoltPlus,
  };
}

export function yearBounds(year: number): { from: string; to: string } {
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

export function monthBoundsYm(year: number, month: number): { from: string; to: string } {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(last).padStart(2, "0")}` };
}

export function inclusiveDays(from: string, to: string): number {
  return Math.round((utcDate(to).getTime() - utcDate(from).getTime()) / 86_400_000) + 1;
}

export function resolveFinanceFilter(input: {
  preset?: string | null;
  from?: string | null;
  to?: string | null;
  year?: string | null;
  month?: string | null;
  brand?: string | null;
  today: string;
}): { ok: true; filter: FinanceFilter } | { ok: false; error: string } {
  const todayYear = Number(input.today.slice(0, 4));
  const todayMonth = Number(input.today.slice(5, 7));
  const year = input.year ? Number(input.year) : todayYear;
  const month = input.month ? Number(input.month) : todayMonth;
  const preset = input.preset === "year" || input.preset === "custom" || input.preset === "month" ? input.preset : (input.from || input.to ? "custom" : "year");
  let from: string;
  let to: string;
  if (preset === "year") {
    if (!Number.isInteger(year) || year < 2020 || year > 2100) return { ok: false, error: "Godina nije ispravna." };
    ({ from, to } = yearBounds(year));
  } else if (preset === "month") {
    if (!Number.isInteger(year) || year < 2020 || year > 2100) return { ok: false, error: "Godina nije ispravna." };
    if (!Number.isInteger(month) || month < 1 || month > 12) return { ok: false, error: "Mjesec nije ispravan." };
    ({ from, to } = monthBoundsYm(year, month));
  } else {
    const parsedFrom = input.from ? parseFinanceDate(input.from) : null;
    const parsedTo = input.to ? parseFinanceDate(input.to) : null;
    if (!parsedFrom || !parsedTo) return { ok: false, error: "Odaberite ispravan raspon datuma." };
    if (parsedFrom > parsedTo) return { ok: false, error: "Početak raspona mora biti prije kraja." };
    if (inclusiveDays(parsedFrom, parsedTo) > WOLT_FINANCE_MAX_RANGE_DAYS) {
      return { ok: false, error: `Raspon može imati najviše ${WOLT_FINANCE_MAX_RANGE_DAYS} dana.` };
    }
    from = parsedFrom;
    to = parsedTo;
  }
  const brandId = input.brand?.trim() || undefined;
  return {
    ok: true,
    filter: {
      from,
      to,
      brandId,
      preset,
      year: preset === "custom" ? Number(from.slice(0, 4)) : year,
      month: preset === "month" ? month : Number(from.slice(5, 7)),
    },
  };
}

function parseLines(value: unknown): ParsedInvoiceLine[] {
  const lines: ParsedInvoiceLine[] = [];
  asArray(value).forEach((raw, index) => {
    const row = readObject(raw);
    if (!row) return;
    const kind = parseText(row.kind, 80) ?? "other_item";
    lines.push({
      lineNo: parseIntSafe(row.line_no, index + 1) || index + 1,
      section: parseText(row.section, 120),
      kind,
      description: parseText(row.description, 500),
      ratePct: parsePct(row.rate_pct),
      baseSalesGross: parseOptionalMoney(row.base_sales_gross),
      net: parseSignedMoney(row.net),
      vatRatePct: parsePct(row.vat_rate_pct) ?? WOLT_INVOICE_VAT_PCT,
      vat: parseSignedMoney(row.vat),
      gross: parseSignedMoney(row.gross),
    });
  });
  const used = new Set<number>();
  return lines.map((line, index) => {
    let lineNo = line.lineNo;
    while (used.has(lineNo)) lineNo += 1;
    used.add(lineNo);
    return { ...line, lineNo: lineNo || index + 1 };
  });
}

function parseCorrections(value: unknown): ParsedCorrection[] {
  return asArray(value).flatMap((raw) => {
    const row = readObject(raw);
    if (!row) return [];
    return [{
      description: parseText(row.description, 500),
      net: parseSignedMoney(row.net),
      vat: parseSignedMoney(row.vat),
      gross: parseSignedMoney(row.gross),
    }];
  });
}

function parseOrders(value: unknown): ParsedOrder[] {
  const orders: ParsedOrder[] = [];
  asArray(value).forEach((raw, index) => {
    const row = readObject(raw);
    if (!row) return;
    const orderDate = parseFinanceDate(row.date) ?? parseFinanceDate(row.order_date);
    if (!orderDate) return;
    orders.push({
      orderDate,
      orderTime: parseText(row.time, 16),
      seq: parseIntSafe(row.seq, index + 1) || index + 1,
      woltPlus: parseBool(row.wolt_plus),
      woltOrderId: parseText(row.wolt_order_id, 80),
      valueGross: parseSignedMoney(row.value_gross),
      valueNet: parseSignedMoney(row.value_net),
      deliveryType: parseText(row.delivery_type, 80),
    });
  });
  const used = new Set<number>();
  return orders.map((order, index) => {
    let seq = order.seq;
    while (used.has(seq)) seq += 1;
    used.add(seq);
    return { ...order, seq: seq || index + 1 };
  });
}

export function parseSettlementPeriod(input: unknown): { ok: true; value: ParsedPeriod } | { ok: false; error: string } {
  const body = readObject(input);
  if (!body) return { ok: false, error: "Razdoblje nije objekt." };
  const periodFrom = parseFinanceDate(body.period_from);
  const periodTo = parseFinanceDate(body.period_to);
  if (!periodFrom || !periodTo) return { ok: false, error: "Razdoblje treba period_from i period_to." };
  if (periodFrom > periodTo) return { ok: false, error: "period_from mora biti prije period_to." };
  const brandName = mapWoltBrandName(body.brand_wolt, body.brand);
  if (!brandName) return { ok: false, error: "Nedostaje Wolt brend." };
  const payout = readObject(body.payout_report) ?? {};
  const invoice = readObject(body.wolt_invoice) ?? {};
  const sales = readObject(body.sales_report) ?? {};
  const summary = readObject(body.summary) ?? {};
  const validation = readObject(body.validation) ?? {};
  const grossSales = parseSignedMoney(payout.gross_sales ?? summary.prihod_gross_sales);
  const payoutCorrections = parseSignedMoney(payout.payout_corrections);
  const woltInvoiceDeducted = parseSignedMoney(payout.wolt_invoice_deducted);
  const netPayout = parseSignedMoney(payout.net_payout ?? summary.net_payout);
  const formulaOk = payoutMatches(netPayout, grossSales, payoutCorrections, woltInvoiceDeducted);
  const incomingIssues = asArray(validation.issues).map((item) => String(item)).filter(Boolean);
  const issues = [...incomingIssues];
  if (!formulaOk) issues.push("neto isplata ≠ bruto prodaja + ispravci + odbitak Wolt računa");
  const commissionNet = parseSignedMoney(invoice.commission_net ?? summary.rashod_commission_net);
  const commissionGross = parseSignedMoney(invoice.commission_gross ?? summary.rashod_commission_gross);
  const invoiceTotalGross = parseSignedMoney(invoice.invoice_total_gross ?? summary.rashod_wolt_invoice_total_gross);
  const periodKey = parseText(body.period_id, 120) ?? `${foldBrand(brandName).replace(/\s+/g, "_")}__${periodFrom}__${periodTo}`;
  return {
    ok: true,
    value: {
      periodKey,
      brandWolt: parseText(body.brand_wolt, 80) ?? brandName,
      brandName,
      locationName: parseText(body.location, 80),
      periodFrom,
      periodTo,
      month: monthFromPeriodTo(periodTo, body.month),
      currency: parseText(body.currency, 8) ?? "EUR",
      payoutDocumentDate: parseFinanceDate(payout.document_date),
      grossSalesBeforeMerchantDiscounts: parseSignedMoney(payout.gross_sales_before_merchant_discounts),
      merchantDiscountsGross: parseSignedMoney(payout.merchant_discounts_gross),
      merchantDiscountsNet: parseSignedMoney(payout.merchant_discounts_net),
      grossSales,
      grossSalesNet: parseSignedMoney(payout.gross_sales_net),
      grossSalesVat: parseSignedMoney(payout.gross_sales_vat),
      payoutCorrections,
      correctionsAdditionsGross: parseSignedMoney(payout.corrections_additions_gross ?? summary.prihod_corrections_additions),
      correctionsDeductionsGross: parseSignedMoney(payout.corrections_deductions_gross ?? summary.rashod_corrections_deductions),
      woltInvoiceDeducted,
      netPayout,
      payoutGmailMessageIds: payout.gmail_message_ids ?? null,
      payoutAttachments: payout.attachments ?? null,
      invoiceDocumentNumber: parseText(invoice.document_number, 80),
      invoiceDocumentDate: parseFinanceDate(invoice.document_date),
      invoiceDueDate: parseFinanceDate(invoice.due_date),
      invoicePaymentMethod: parseText(invoice.payment_method, 80),
      invoiceTotalNet: parseSignedMoney(invoice.invoice_total_net),
      invoiceTotalVat: parseSignedMoney(invoice.invoice_total_vat),
      invoiceTotalGross,
      commissionNet,
      commissionVat: parseSignedMoney(invoice.commission_vat),
      commissionGross,
      commissionBaseGross: parseSignedMoney(invoice.commission_base_gross),
      transactionFeeNet: parseSignedMoney(invoice.transaction_fee_net),
      transactionFeeVat: parseSignedMoney(invoice.transaction_fee_vat),
      transactionFeeGross: parseSignedMoney(invoice.transaction_fee_gross ?? summary.rashod_transaction_fee_gross),
      marketingAdsNet: parseSignedMoney(invoice.marketing_ads_net),
      marketingAdsVat: parseSignedMoney(invoice.marketing_ads_vat),
      marketingAdsGross: parseSignedMoney(invoice.marketing_ads_gross ?? summary.rashod_marketing_ads_gross),
      equipmentTabletNet: parseSignedMoney(invoice.equipment_tablet_net),
      equipmentTabletVat: parseSignedMoney(invoice.equipment_tablet_vat),
      equipmentTabletGross: parseSignedMoney(invoice.equipment_tablet_gross ?? summary.rashod_equipment_tablet_gross),
      additionalFeesNet: parseSignedMoney(invoice.additional_fees_net),
      additionalFeesVat: parseSignedMoney(invoice.additional_fees_vat),
      additionalFeesGross: parseSignedMoney(invoice.additional_fees_gross ?? summary.rashod_additional_fees_gross),
      merchantCreditsNet: parseSignedMoney(invoice.merchant_credits_net),
      merchantCreditsVat: parseSignedMoney(invoice.merchant_credits_vat),
      merchantCreditsGross: parseSignedMoney(invoice.merchant_credits_gross ?? summary.rashod_merchant_credits_gross),
      otherItemsNet: parseSignedMoney(invoice.other_items_net),
      otherItemsGross: parseSignedMoney(invoice.other_items_gross),
      invoiceGmailMessageIds: invoice.gmail_message_ids ?? null,
      invoiceAttachments: invoice.attachments ?? null,
      salesDocumentNumber: parseText(sales.document_number, 80) ?? parseText(invoice.document_number, 80),
      salesDocumentDate: parseFinanceDate(sales.document_date),
      salesTotalGross: parseSignedMoney(sales.sales_total_gross),
      salesTotalNet: parseSignedMoney(sales.sales_total_net),
      orderCount: parseIntSafe(sales.order_count, asArray(sales.orders).length),
      ordersWoltPlus: parseIntSafe(sales.orders_wolt_plus),
      ordersPickup: parseIntSafe(sales.orders_pickup),
      vatSummary: sales.vat_summary ?? null,
      adjustmentSections: sales.adjustment_sections ?? null,
      prihodGrossSales: parseSignedMoney(summary.prihod_gross_sales, grossSales),
      prihodCorrectionsAdditions: parseSignedMoney(summary.prihod_corrections_additions, parseSignedMoney(payout.corrections_additions_gross)),
      rashodCommissionNet: parseSignedMoney(summary.rashod_commission_net, commissionNet),
      rashodCommissionGross: parseSignedMoney(summary.rashod_commission_gross, commissionGross),
      rashodTransactionFeeGross: parseSignedMoney(summary.rashod_transaction_fee_gross, parseSignedMoney(invoice.transaction_fee_gross)),
      rashodMarketingAdsGross: parseSignedMoney(summary.rashod_marketing_ads_gross, parseSignedMoney(invoice.marketing_ads_gross)),
      rashodEquipmentTabletGross: parseSignedMoney(summary.rashod_equipment_tablet_gross, parseSignedMoney(invoice.equipment_tablet_gross)),
      rashodAdditionalFeesGross: parseSignedMoney(summary.rashod_additional_fees_gross, parseSignedMoney(invoice.additional_fees_gross)),
      rashodMerchantCreditsGross: parseSignedMoney(summary.rashod_merchant_credits_gross, parseSignedMoney(invoice.merchant_credits_gross)),
      rashodCorrectionsDeductions: parseSignedMoney(summary.rashod_corrections_deductions, parseSignedMoney(payout.corrections_deductions_gross)),
      rashodWoltInvoiceTotalGross: parseSignedMoney(summary.rashod_wolt_invoice_total_gross, invoiceTotalGross),
      effectiveCommissionPct: parsePct(summary.effective_commission_pct_net_of_gross_sales)
        ?? (grossSales === 0 ? 0 : roundPct((commissionNet / grossSales) * 100)),
      validationOk: formulaOk && validation.ok !== false,
      validationIssues: issues,
      validationFormula: parseText(validation.formula, 200) ?? "net_payout = gross_sales + payout_corrections + wolt_invoice_deducted",
      sourceGmailMessageIds: body.source_gmail_message_ids ?? null,
      lines: parseLines(invoice.lines),
      corrections: parseCorrections(payout.correction_lines),
      orders: parseOrders(sales.orders),
    },
  };
}

export function parseNotice(input: unknown): ParsedNotice | null {
  const body = readObject(input);
  if (!body) return null;
  const gmailMessageId = parseText(body.gmail_message_id, 120);
  if (!gmailMessageId) return null;
  return {
    gmailMessageId,
    emailDate: parseDateTime(body.email_date),
    subject: parseText(body.subject, 300),
    venue: parseText(body.venue, 120),
    menuItem: parseText(body.menu_item, 200),
    rateFromPct: parsePct(body.rate_from_pct),
    rateToPct: parsePct(body.rate_to_pct),
    effectiveFromText: parseText(body.effective_from_text, 200),
    woltPlusChange: parseText(body.wolt_plus_change, 200),
    text: parseText(body.text, 4000),
  };
}

export function parseGap(input: unknown): ParsedGap | null {
  const body = readObject(input);
  if (!body) return null;
  const missingFrom = parseFinanceDate(body.missing_from);
  const missingTo = parseFinanceDate(body.missing_to);
  const brandWolt = parseText(body.brand_wolt, 80);
  const brand = mapWoltBrandName(body.brand_wolt, body.brand);
  if (!missingFrom || !missingTo || !brandWolt || !brand) return null;
  return { brandWolt, brand, missingFrom, missingTo };
}

export function parseImportBody(input: unknown): {
  ok: true;
  periods: ParsedPeriod[];
  notices: ParsedNotice[];
  gaps: ParsedGap[];
} | { ok: false; error: string } {
  const body = readObject(input);
  if (!body) return { ok: false, error: "Tijelo zahtjeva mora biti JSON objekt." };
  const rawPeriods = body.periods === undefined ? [] : body.periods;
  if (!Array.isArray(rawPeriods)) return { ok: false, error: "Polje periods mora biti niz." };
  if (rawPeriods.length > WOLT_FINANCE_MAX_PERIODS) {
    return { ok: false, error: `Jedan zahtjev smije imati najviše ${WOLT_FINANCE_MAX_PERIODS} razdoblja. Šaljite serije od ${WOLT_FINANCE_RECOMMENDED_BATCH}.` };
  }
  const periods: ParsedPeriod[] = [];
  for (const [index, raw] of rawPeriods.entries()) {
    const parsed = parseSettlementPeriod(raw);
    if (!parsed.ok) return { ok: false, error: `Razdoblje ${index + 1}: ${parsed.error}` };
    periods.push(parsed.value);
  }
  const notices = asArray(body.notices).map(parseNotice).filter((item): item is ParsedNotice => item !== null);
  const gaps = asArray(body.gaps).map(parseGap).filter((item): item is ParsedGap => item !== null);
  if (periods.length === 0 && notices.length === 0 && gaps.length === 0) {
    return { ok: false, error: "Pošaljite periods, notices ili gaps." };
  }
  return { ok: true, periods, notices, gaps };
}

export function formatHrMoney(value: number): string {
  return formatEur(value).replace(" €", "");
}

export function kindLabel(kind: string): string {
  return WOLT_KIND_LABELS[kind] ?? kind;
}

export function monthLabel(month: string): string {
  const [year, mm] = month.split("-").map(Number);
  if (!year || !mm) return month;
  return `${MONTH_LABELS_HR[mm - 1]} ${year}.`;
}

export function decimalString(value: number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return moneyString(value);
}

export function pctString(value: number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return roundPct(value).toFixed(4);
}
