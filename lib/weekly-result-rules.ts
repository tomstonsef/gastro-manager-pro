import { addIsoDays, mondayOf } from "@/lib/ops-rules";
import { formatEur, formatIsoHr } from "@/lib/wolt-rules";

export { formatEur, formatIsoHr };

export const WEEKLY_RESULT_UNAUTH = "Prijava je obavezna.";
export const WEEKLY_RESULT_FORBIDDEN = "Nemate ovlast za tjedni rezultat.";
export const WEEKLY_RESULT_WRITE_FORBIDDEN = "Unos fiksnih troškova, plaća i postavki rade vlasnik i administrator.";
export const REMARIS_SALES_IMPORT_FORBIDDEN = "Uvoz Remaris prometa rade vlasnik i administrator.";
export const REMARIS_SALES_MAX_ROWS = 2000;
export const REMARIS_SALES_MAX_EXPANDED = 20000;
export const REMARIS_SALES_MAX_BYTES = 4 * 1024 * 1024;

export const FIXED_COST_CATEGORIES = [
  "NAJAM",
  "REZIJE_STRUJA",
  "REZIJE_VODA",
  "REZIJE_PLIN",
  "REZIJE_OSTALO",
  "KNJIGOVODSTVO",
  "LEASING",
  "KREDIT",
  "OSTALO",
] as const;
export type FixedCostCategoryName = (typeof FIXED_COST_CATEGORIES)[number];

export const FIXED_COST_FREQUENCIES = ["MONTHLY", "QUARTERLY", "YEARLY", "ONE_OFF"] as const;
export type FixedCostFrequencyName = (typeof FIXED_COST_FREQUENCIES)[number];

export const FIXED_COST_CATEGORY_LABELS: Record<FixedCostCategoryName, string> = {
  NAJAM: "Najam",
  REZIJE_STRUJA: "Režije — struja",
  REZIJE_VODA: "Režije — voda",
  REZIJE_PLIN: "Režije — plin",
  REZIJE_OSTALO: "Režije — ostalo",
  KNJIGOVODSTVO: "Knjigovodstvo",
  LEASING: "Leasing",
  KREDIT: "Kredit",
  OSTALO: "Ostalo",
};

export const FIXED_COST_FREQUENCY_LABELS: Record<FixedCostFrequencyName, string> = {
  MONTHLY: "Mjesečno",
  QUARTERLY: "Kvartalno",
  YEARLY: "Godišnje",
  ONE_OFF: "Jednokratno",
};

export type ResultBasis = "net" | "gross";

export function parseBasis(value: string | null | undefined): ResultBasis {
  return value === "gross" ? "gross" : "net";
}

export function basisLabel(basis: ResultBasis): string {
  return basis === "gross" ? "s PDV-om" : "bez PDV-a";
}

export function basisTitle(basis: ResultBasis): string {
  return basis === "gross" ? "Bruto (s PDV-om)" : "Neto (bez PDV-a)";
}

export function moneyHeader(label: string, basis: ResultBasis): string {
  return `${label} (${basisLabel(basis)})`;
}

export const DEFAULT_PURCHASE_VAT_FALLBACK_PCT = 13;

export function defaultVatDeductible(category: FixedCostCategoryName): boolean {
  return category !== "KREDIT" && category !== "OSTALO";
}

export function estimateNetFromGross(gross: number, ratePct: number): { net: number; vat: number } {
  const rate = Number.isFinite(ratePct) && ratePct >= 0 ? ratePct : DEFAULT_PURCHASE_VAT_FALLBACK_PCT;
  const net = roundMoney(gross / (1 + rate / 100));
  return { net, vat: roundMoney(gross - net) };
}

export function derivedSalesVatRatePct(vatTotal: number, netTotal: number): number | null {
  if (!netTotal) return null;
  return roundMoney((vatTotal / netTotal) * 100);
}

export function purchaseAmounts(input: {
  gross: number;
  net: number;
  vat: number;
  vatSplitKnown: boolean;
  ratePct: number;
}): { net: number; vat: number; gross: number; estimated: boolean } {
  const net = roundMoney(input.net);
  if (input.vatSplitKnown) {
    const vat = roundMoney(input.vat);
    return { net, vat, gross: roundMoney(input.gross || net + vat), estimated: false };
  }
  const vat = roundMoney(net * (Number.isFinite(input.ratePct) ? input.ratePct : DEFAULT_PURCHASE_VAT_FALLBACK_PCT) / 100);
  return { net, vat, gross: roundMoney(net + vat), estimated: true };
}

export function fixedCostBasisAmount(input: {
  gross: number;
  vatAmount: number | null;
  vatDeductible: boolean;
  basis: ResultBasis;
}): { cost: number; inputVat: number } {
  const gross = roundMoney(input.gross);
  const vat = input.vatAmount === null ? 0 : roundMoney(input.vatAmount);
  if (input.basis === "gross" || !input.vatDeductible || input.vatAmount === null) {
    return { cost: gross, inputVat: input.vatDeductible ? vat : 0 };
  }
  return { cost: roundMoney(gross - vat), inputVat: vat };
}

export const PAYROLL_SOURCE_LABELS = {
  MANUAL: "Ručni unos troška plaća (bruto II)",
  FINANCE: "Financije — kategorija Plaće i doprinosi",
  CONTRACTS: "Ugovorene mjesečne plaće zaposlenika (nema rekapitulacije bruto II u aplikaciji)",
  NONE: "Nema podataka o plaćama",
} as const;
export type PayrollSource = keyof typeof PAYROLL_SOURCE_LABELS;

export const DOUBLE_COUNT_RULES = [
  "Zadani prikaz je neto (bez PDV-a). Bruto (s PDV-om) uključuje se prekidačem.",
  "Prihod Remaris neto: zbroj netAmount (Ukupno − PDV − PNP). Bruto prikaz koristi grossAmount. PDV i PNP prikazuju se odvojeno.",
  "Wolt narudžbe su već u Remaris kasi (ZAP Gripe / Pogon). Zadano je „Wolt prodaja je već u Remaris prometu”: Wolt obračunska prodaja se ne zbraja ponovno, a udio Wolt prodaje čita se iz paymentType=Wolt.",
  "Wolt rashod neto: invoice_total_net, odnosno provizija neto + naknade neto. Pretporez na Wolt računu nije trošak na neto osnovi. Odbitci ispravaka koriste neto kad postoji.",
  "Financije PRIHOD_KASA: ulazi samo na dane bez Remaris prometa.",
  "Financije PRIHOD_WOLT: ulazi samo na dane bez Wolt obračuna i samo kad Wolt nije već u Remarisu.",
  "Financije PRIHOD_OSTALO: uvijek ulazi u ostali prihod.",
  "Nabava: Remaris Ukupno je neto (bez PDV-a). netAmount je mjerodavan. Na neto osnovi nabava je netAmount, bez procjene. Na bruto osnovi dokument bez PDV-a dobiva procijenjeni PDV i oznaku procjena. Stvarni vatAmount zamjenjuje procjenu. Financije DOBAVLJACI ulaze samo na dane bez Remaris nabave.",
  "Plaće: ručni bruto II za mjesec ima prednost; zatim financije PLACE; zatim zbroj ugovorenih plaća aktivnih zaposlenika. Financije PLACE se ne zbrajaju drugi put kad je izvor PLACE ili ručni unos.",
  "Fiksni troškovi: iznos je bruto. Na neto osnovi, ako je PDV unesen i „PDV se može odbiti”, trošak je bruto − PDV. Financije NAJAM se preskaču ako postoji fiksni NAJAM koji pokriva taj dan. Financije REZIJE se preskaču ako postoji bilo koji fiksni režijski trošak koji pokriva taj dan.",
  "Stari dnevni Wolt unosi (WoltEntry) se ne koriste, da se ne duplicira obračun WoltSettlementPeriod.",
  "Remaris lokali mapiraju se na objekte: ZAP Kitchen & Bar na glavni restoran, ZAP Gripe na Pogon. Mapiranje se može promijeniti u postavkama.",
  "Nabava iz Remarisa nema lokaciju: na prikazu jednog objekta ulazi samo na razini tvrtke.",
] as const;

export const DEFAULT_REMARIS_OBJECT_MAP: { objectName: string; locationHints: string[] }[] = [
  { objectName: "ZAP Kitchen & Bar", locationHints: ["zap kitchen & bar", "zap kitchen and bar", "zap kitchen", "kitchen & bar", "kitchen and bar"] },
  { objectName: "ZAP Gripe", locationHints: ["pogon", "zap gripe", "gripe"] },
];

export function foldPaymentType(value: string): string {
  return value.trim().toLocaleLowerCase("hr-HR");
}

export function isWoltPayment(value: string): boolean {
  return foldPaymentType(value) === "wolt";
}

export function isGlovoPayment(value: string): boolean {
  return foldPaymentType(value) === "glovo";
}

export function matchLocationHint(locationName: string, hints: string[]): boolean {
  const folded = locationName.trim().toLocaleLowerCase("hr-HR");
  return hints.some((hint) => folded === hint || folded.includes(hint));
}

export type IsoWeek = {
  year: number;
  week: number;
  key: string;
  from: string;
  to: string;
};

export type DailySalesInput = {
  date?: string | null;
  periodFrom?: string | null;
  periodTo?: string | null;
  objectName?: string | null;
  register?: string | null;
  paymentType?: string | null;
  receiptCount?: number | string | null;
  net?: number | string | null;
  vat?: number | string | null;
  pnp?: number | string | null;
  gross?: number | string | null;
  sourceRef?: string | null;
  source?: string | null;
  locationId?: string | null;
};

export type ExpandedDailySale = {
  date: string;
  objectName: string;
  register: string;
  paymentType: string;
  receiptCount: number;
  netAmount: number;
  vatAmount: number;
  pnpAmount: number;
  grossAmount: number;
  source: string;
  sourceRef: string;
  locationId: string | null;
};

export type FixedCostInput = {
  locationId?: string | null;
  category?: string | null;
  name?: string | null;
  amount?: number | string | null;
  vatAmount?: number | string | null;
  vatDeductible?: boolean | string | null;
  frequency?: string | null;
  validFrom?: string | null;
  validTo?: string | null;
  note?: string | null;
};

export type ParsedFixedCost = {
  locationId: string | null;
  category: FixedCostCategoryName;
  name: string;
  amount: number;
  vatAmount: number | null;
  vatDeductible: boolean;
  frequency: FixedCostFrequencyName;
  validFrom: string;
  validTo: string | null;
  note: string | null;
};

export type DayBucket = {
  date: string;
  remarisRevenue: number;
  remarisWoltRevenue: number;
  remarisGlovoRevenue: number;
  woltRevenue: number;
  otherRevenue: number;
  supplierSpend: number;
  woltCommissionNet: number;
  woltCommissionGross: number;
  woltOtherFees: number;
  payroll: number;
  fixedByCategory: Record<FixedCostCategoryName, number>;
  otherExpense: number;
  outputVat: number;
  inputVat: number;
  purchaseEstimated: boolean;
  hasRemarisSales: boolean;
  hasWoltPeriod: boolean;
  hasSupplierSpend: boolean;
};

export type WeekTotals = {
  key: string;
  year: number;
  week: number;
  from: string;
  to: string;
  remarisRevenue: number;
  remarisWoltRevenue: number;
  remarisGlovoRevenue: number;
  woltSharePct: number | null;
  woltRevenue: number;
  otherRevenue: number;
  revenue: number;
  supplierSpend: number;
  payroll: number;
  woltCommissionNet: number;
  woltCommissionGross: number;
  woltOtherFees: number;
  woltCosts: number;
  fixedByCategory: Record<FixedCostCategoryName, number>;
  fixedTotal: number;
  otherExpense: number;
  expense: number;
  result: number;
  outputVat: number;
  inputVat: number;
  vatLiability: number;
  purchaseEstimated: boolean;
  marginPct: number | null;
  foodCostPct: number | null;
  labourPct: number | null;
  badges: string[];
  payrollSources: { month: string; source: PayrollSource; label: string }[];
};

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatHrMoney(value: number): string {
  return formatEur(value).replace(" €", "");
}

export function formatHrPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value.toLocaleString("hr-HR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
}

export function parseIsoDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const hr = /^(\d{1,2})\.(\d{1,2})\.(\d{4})\.?$/.exec(trimmed);
  if (!hr) return null;
  const day = Number(hr[1]);
  const month = Number(hr[2]);
  const year = Number(hr[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return parseIsoDate(iso) === iso ? iso : null;
}

export function parseMoney(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return roundMoney(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s/g, "").replace("€", "");
  if (!trimmed) return null;
  const normalized = trimmed.includes(",") ? trimmed.replace(/\./g, "").replace(",", ".") : trimmed;
  if (!/^-?\d+(\.\d{1,4})?$/.test(normalized)) return null;
  return roundMoney(Number(normalized));
}

export function inclusiveDays(from: string, to: string): string[] {
  if (from > to) return [];
  const days: string[] = [];
  let cursor = from;
  while (cursor <= to && days.length < 400) {
    days.push(cursor);
    cursor = addIsoDays(cursor, 1);
  }
  return days;
}

export function spreadEvenly(total: number, days: number): number[] {
  if (days <= 0) return [];
  const cents = Math.round(roundMoney(total) * 100);
  const sign = cents < 0 ? -1 : 1;
  const abs = Math.abs(cents);
  const base = Math.trunc(abs / days);
  const rem = abs - base * days;
  return Array.from({ length: days }, (_, index) => (sign * (base + (index === days - 1 ? rem : 0))) / 100);
}

export function isoWeekYear(isoDate: string): { year: number; week: number } {
  const monday = mondayOf(isoDate);
  const thursday = addIsoDays(monday, 3);
  const year = Number(thursday.slice(0, 4));
  const jan4 = `${year}-01-04`;
  const week1Monday = mondayOf(jan4);
  const week = Math.round((Date.parse(`${monday}T00:00:00Z`) - Date.parse(`${week1Monday}T00:00:00Z`)) / 86400000 / 7) + 1;
  return { year, week };
}

export function weekKey(year: number, week: number): string {
  return `${year}-W${String(week).padStart(2, "0")}`;
}

export function parseWeekKey(value: string | null | undefined): IsoWeek | null {
  const match = /^(\d{4})-W(\d{2})$/.exec((value ?? "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  const weeks = isoWeeksOfYear(year);
  return weeks.find((item) => item.week === week) ?? null;
}

export function isoWeeksOfYear(year: number): IsoWeek[] {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return [];
  const weeks: IsoWeek[] = [];
  let monday = mondayOf(`${year}-01-04`);
  for (let week = 1; week <= 53; week += 1) {
    const thursday = addIsoDays(monday, 3);
    if (Number(thursday.slice(0, 4)) !== year) break;
    weeks.push({
      year,
      week,
      key: weekKey(year, week),
      from: monday,
      to: addIsoDays(monday, 6),
    });
    monday = addIsoDays(monday, 7);
  }
  return weeks;
}

export function yearDateRange(year: number): { from: string; to: string } | null {
  const weeks = isoWeeksOfYear(year);
  if (weeks.length === 0) return null;
  return { from: weeks[0]!.from, to: weeks[weeks.length - 1]!.to };
}

export function emptyFixed(): Record<FixedCostCategoryName, number> {
  return {
    NAJAM: 0,
    REZIJE_STRUJA: 0,
    REZIJE_VODA: 0,
    REZIJE_PLIN: 0,
    REZIJE_OSTALO: 0,
    KNJIGOVODSTVO: 0,
    LEASING: 0,
    KREDIT: 0,
    OSTALO: 0,
  };
}

export function emptyDay(date: string): DayBucket {
  return {
    date,
    remarisRevenue: 0,
    remarisWoltRevenue: 0,
    remarisGlovoRevenue: 0,
    woltRevenue: 0,
    otherRevenue: 0,
    supplierSpend: 0,
    woltCommissionNet: 0,
    woltCommissionGross: 0,
    woltOtherFees: 0,
    payroll: 0,
    fixedByCategory: emptyFixed(),
    otherExpense: 0,
    outputVat: 0,
    inputVat: 0,
    purchaseEstimated: false,
    hasRemarisSales: false,
    hasWoltPeriod: false,
    hasSupplierSpend: false,
  };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function monthKey(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function daysInQuarter(isoDate: string): number {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const startMonth = Math.floor((month - 1) / 3) * 3 + 1;
  let total = 0;
  for (let offset = 0; offset < 3; offset += 1) total += daysInMonth(year, startMonth + offset);
  return total;
}

export function daysInYear(year: number): number {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
}

export function fixedCostOnDay(
  cost: { amount: number; frequency: FixedCostFrequencyName; validFrom: string; validTo: string | null },
  isoDate: string,
): number {
  if (isoDate < cost.validFrom) return 0;
  if (cost.validTo && isoDate > cost.validTo) return 0;
  if (cost.frequency === "ONE_OFF") {
    if (cost.validTo) {
      const days = inclusiveDays(cost.validFrom, cost.validTo).length;
      return days > 0 ? roundMoney(cost.amount / days) : 0;
    }
    return isoDate === cost.validFrom ? roundMoney(cost.amount) : 0;
  }
  if (cost.frequency === "MONTHLY") {
    const year = Number(isoDate.slice(0, 4));
    const month = Number(isoDate.slice(5, 7));
    return roundMoney(cost.amount / daysInMonth(year, month));
  }
  if (cost.frequency === "QUARTERLY") return roundMoney(cost.amount / daysInQuarter(isoDate));
  return roundMoney(cost.amount / daysInYear(Number(isoDate.slice(0, 4))));
}

export function pctOf(part: number, whole: number): number | null {
  if (!whole) return null;
  return roundMoney((part / whole) * 100);
}

export function completeDailyAmounts(input: { net?: number | null; vat?: number | null; pnp?: number | null; gross?: number | null }):
  | { netAmount: number; vatAmount: number; pnpAmount: number; grossAmount: number }
  | { error: string } {
  const net = input.net ?? null;
  const vat = input.vat ?? null;
  const pnp = input.pnp ?? null;
  const gross = input.gross ?? null;
  if (gross === null && net === null) return { error: "Nedostaje bruto ili neto iznos." };
  if (gross !== null && net !== null && vat !== null) {
    const pnpAmount = pnp !== null ? roundMoney(pnp) : roundMoney(Math.max(0, gross - net - vat));
    return { netAmount: roundMoney(net), vatAmount: roundMoney(vat), pnpAmount, grossAmount: roundMoney(gross) };
  }
  if (gross !== null && net !== null) {
    const rest = roundMoney(gross - net);
    const pnpAmount = pnp !== null ? roundMoney(pnp) : 0;
    return { netAmount: roundMoney(net), vatAmount: roundMoney(rest - pnpAmount), pnpAmount, grossAmount: roundMoney(gross) };
  }
  if (gross !== null && vat !== null) {
    const pnpAmount = pnp !== null ? roundMoney(pnp) : 0;
    return { netAmount: roundMoney(gross - vat - pnpAmount), vatAmount: roundMoney(vat), pnpAmount, grossAmount: roundMoney(gross) };
  }
  if (net !== null && vat !== null) {
    const pnpAmount = pnp !== null ? roundMoney(pnp) : 0;
    return { netAmount: roundMoney(net), vatAmount: roundMoney(vat), pnpAmount, grossAmount: roundMoney(net + vat + pnpAmount) };
  }
  if (gross !== null) return { netAmount: roundMoney(gross), vatAmount: 0, pnpAmount: pnp !== null ? roundMoney(pnp) : 0, grossAmount: roundMoney(gross) };
  return { netAmount: roundMoney(net ?? 0), vatAmount: 0, pnpAmount: pnp !== null ? roundMoney(pnp) : 0, grossAmount: roundMoney(net ?? 0) };
}

function parseCount(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const parsed = typeof value === "number" ? value : Number(String(value).trim().replace(",", "."));
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed);
}

function spreadCounts(total: number, days: number): number[] {
  if (days <= 0) return [];
  const base = Math.trunc(total / days);
  const rem = total - base * days;
  return Array.from({ length: days }, (_, index) => base + (index === days - 1 ? rem : 0));
}

function blankToEmpty(value: string | null | undefined): string {
  return (value ?? "").trim();
}

export function expandDailySalesRow(row: DailySalesInput, index: number): { rows: ExpandedDailySale[] } | { error: string } {
  const objectName = blankToEmpty(row.objectName);
  if (!objectName) return { error: `Redak ${index + 1}: nedostaje objectName.` };
  const amounts = completeDailyAmounts({
    net: parseMoney(row.net ?? null),
    vat: parseMoney(row.vat ?? null),
    pnp: parseMoney(row.pnp ?? null),
    gross: parseMoney(row.gross ?? null),
  });
  if ("error" in amounts) return { error: `Redak ${index + 1}: ${amounts.error}` };
  const date = parseIsoDate(row.date ?? "");
  const periodFrom = parseIsoDate(row.periodFrom ?? "");
  const periodTo = parseIsoDate(row.periodTo ?? "");
  let days: string[] = [];
  if (date) days = [date];
  else if (periodFrom && periodTo) {
    if (periodFrom > periodTo) return { error: `Redak ${index + 1}: periodFrom je nakon periodTo.` };
    days = inclusiveDays(periodFrom, periodTo);
  } else {
    return { error: `Redak ${index + 1}: pošaljite date ili periodFrom i periodTo.` };
  }
  if (days.length === 0) return { error: `Redak ${index + 1}: razdoblje nema dana.` };
  const nets = spreadEvenly(amounts.netAmount, days.length);
  const vats = spreadEvenly(amounts.vatAmount, days.length);
  const pnps = spreadEvenly(amounts.pnpAmount, days.length);
  const grosses = spreadEvenly(amounts.grossAmount, days.length);
  const receipts = spreadCounts(parseCount(row.receiptCount), days.length);
  const register = blankToEmpty(row.register);
  const paymentType = foldPaymentType(blankToEmpty(row.paymentType));
  const source = blankToEmpty(row.source) || "REMARIS_IMPORT";
  const sourceRef = blankToEmpty(row.sourceRef);
  const locationId = blankToEmpty(row.locationId) || null;
  return {
    rows: days.map((day, dayIndex) => ({
      date: day,
      objectName,
      register,
      paymentType,
      receiptCount: receipts[dayIndex] ?? 0,
      netAmount: nets[dayIndex] ?? 0,
      vatAmount: vats[dayIndex] ?? 0,
      pnpAmount: pnps[dayIndex] ?? 0,
      grossAmount: grosses[dayIndex] ?? 0,
      source,
      sourceRef,
      locationId,
    })),
  };
}

export function parseDailySalesImport(input: unknown): { ok: true; rows: ExpandedDailySale[] } | { ok: false; error: string } {
  if (!input || typeof input !== "object") return { ok: false, error: "Tijelo zahtjeva mora biti JSON objekt." };
  const rows = (input as { rows?: unknown }).rows;
  if (!Array.isArray(rows)) return { ok: false, error: "Polje rows mora biti niz." };
  if (rows.length === 0) return { ok: false, error: "Pošaljite barem jedan redak prometa." };
  if (rows.length > REMARIS_SALES_MAX_ROWS) {
    return { ok: false, error: `Jedan zahtjev smije imati najviše ${REMARIS_SALES_MAX_ROWS} redaka.` };
  }
  const expanded: ExpandedDailySale[] = [];
  for (const [index, raw] of rows.entries()) {
    if (!raw || typeof raw !== "object") return { ok: false, error: `Redak ${index + 1}: očekivan je objekt.` };
    const parsed = expandDailySalesRow(raw as DailySalesInput, index);
    if ("error" in parsed) return { ok: false, error: parsed.error };
    expanded.push(...parsed.rows);
    if (expanded.length > REMARIS_SALES_MAX_EXPANDED) {
      return { ok: false, error: `Nakon raspodjele po danima zahtjev prelazi ${REMARIS_SALES_MAX_EXPANDED} dnevnih redaka.` };
    }
  }
  return { ok: true, rows: expanded };
}

export function parseFixedCostInput(input: FixedCostInput): { ok: true; value: ParsedFixedCost } | { ok: false; error: string } {
  const name = blankToEmpty(input.name);
  if (!name) return { ok: false, error: "Naziv fiksnog troška je obavezan." };
  const category = blankToEmpty(input.category) as FixedCostCategoryName;
  if (!FIXED_COST_CATEGORIES.includes(category)) return { ok: false, error: "Kategorija fiksnog troška nije ispravna." };
  const frequency = blankToEmpty(input.frequency) as FixedCostFrequencyName;
  if (!FIXED_COST_FREQUENCIES.includes(frequency)) return { ok: false, error: "Učestalost nije ispravna." };
  const amount = parseMoney(input.amount ?? null);
  if (amount === null || amount < 0) return { ok: false, error: "Iznos fiksnog troška nije ispravan." };
  const vatAmount = input.vatAmount === null || input.vatAmount === undefined || input.vatAmount === ""
    ? null
    : parseMoney(input.vatAmount);
  if (input.vatAmount !== null && input.vatAmount !== undefined && input.vatAmount !== "" && vatAmount === null) {
    return { ok: false, error: "PDV fiksnog troška nije ispravan." };
  }
  const validFrom = parseIsoDate(input.validFrom ?? "");
  if (!validFrom) return { ok: false, error: "Datum početka nije ispravan." };
  const validTo = input.validTo ? parseIsoDate(input.validTo) : null;
  if (input.validTo && !validTo) return { ok: false, error: "Datum kraja nije ispravan." };
  if (validTo && validTo < validFrom) return { ok: false, error: "Datum kraja je prije početka." };
  return {
    ok: true,
    value: {
      locationId: blankToEmpty(input.locationId) || null,
      category,
      name,
      amount,
      vatAmount,
      vatDeductible: input.vatDeductible === undefined || input.vatDeductible === null || input.vatDeductible === ""
        ? defaultVatDeductible(category)
        : input.vatDeductible === true || input.vatDeductible === "true" || input.vatDeductible === "on" || input.vatDeductible === "1",
      frequency,
      validFrom,
      validTo,
      note: blankToEmpty(input.note) || null,
    },
  };
}

export function isFixedCostCategory(value: string): value is FixedCostCategoryName {
  return (FIXED_COST_CATEGORIES as readonly string[]).includes(value);
}

export function rezijeCategories(): FixedCostCategoryName[] {
  return ["REZIJE_STRUJA", "REZIJE_VODA", "REZIJE_PLIN", "REZIJE_OSTALO"];
}

export function payrollSourceForMonth(input: {
  hasManual: boolean;
  hasFinancePlace: boolean;
  contractTotal: number;
}): PayrollSource {
  if (input.hasManual) return "MANUAL";
  if (input.hasFinancePlace) return "FINANCE";
  if (input.contractTotal > 0) return "CONTRACTS";
  return "NONE";
}

export function rollupWeek(
  week: IsoWeek,
  days: Map<string, DayBucket>,
  payrollSources: { month: string; source: PayrollSource; label: string }[],
  options: { woltInRemaris: boolean; locationScoped: boolean; basis?: ResultBasis },
): WeekTotals {
  const totals = {
    remarisRevenue: 0,
    remarisWoltRevenue: 0,
    remarisGlovoRevenue: 0,
    woltRevenue: 0,
    otherRevenue: 0,
    supplierSpend: 0,
    payroll: 0,
    woltCommissionNet: 0,
    woltCommissionGross: 0,
    woltOtherFees: 0,
    otherExpense: 0,
    outputVat: 0,
    inputVat: 0,
    purchaseEstimated: false,
    fixedByCategory: emptyFixed(),
    hasRemarisSales: false,
    hasWoltPeriod: false,
    hasSupplierSpend: false,
    hasPayroll: false,
  };
  for (const date of inclusiveDays(week.from, week.to)) {
    const day = days.get(date) ?? emptyDay(date);
    totals.remarisRevenue += day.remarisRevenue;
    totals.remarisWoltRevenue += day.remarisWoltRevenue;
    totals.remarisGlovoRevenue += day.remarisGlovoRevenue;
    totals.woltRevenue += day.woltRevenue;
    totals.otherRevenue += day.otherRevenue;
    totals.supplierSpend += day.supplierSpend;
    totals.payroll += day.payroll;
    totals.woltCommissionNet += day.woltCommissionNet;
    totals.woltCommissionGross += day.woltCommissionGross;
    totals.woltOtherFees += day.woltOtherFees;
    totals.otherExpense += day.otherExpense;
    totals.outputVat += day.outputVat;
    totals.inputVat += day.inputVat;
    totals.purchaseEstimated = totals.purchaseEstimated || day.purchaseEstimated;
    for (const category of FIXED_COST_CATEGORIES) {
      totals.fixedByCategory[category] += day.fixedByCategory[category];
    }
    totals.hasRemarisSales = totals.hasRemarisSales || day.hasRemarisSales;
    totals.hasWoltPeriod = totals.hasWoltPeriod || day.hasWoltPeriod;
    totals.hasSupplierSpend = totals.hasSupplierSpend || day.hasSupplierSpend;
    totals.hasPayroll = totals.hasPayroll || day.payroll !== 0;
  }
  const remarisRevenue = roundMoney(totals.remarisRevenue);
  const remarisWoltRevenue = roundMoney(totals.remarisWoltRevenue);
  const remarisGlovoRevenue = roundMoney(totals.remarisGlovoRevenue);
  const woltRevenue = options.woltInRemaris ? 0 : roundMoney(totals.woltRevenue);
  const otherRevenue = roundMoney(totals.otherRevenue);
  const revenue = roundMoney(remarisRevenue + woltRevenue + otherRevenue);
  const supplierSpend = roundMoney(totals.supplierSpend);
  const payroll = roundMoney(totals.payroll);
  const woltCommissionNet = roundMoney(totals.woltCommissionNet);
  const woltCommissionGross = roundMoney(totals.woltCommissionGross);
  const woltOtherFees = roundMoney(totals.woltOtherFees);
  const basis = options.basis ?? "gross";
  const woltCosts = basis === "net"
    ? roundMoney(woltCommissionNet + woltOtherFees)
    : roundMoney(woltCommissionGross + woltOtherFees);
  const otherExpense = roundMoney(totals.otherExpense);
  const fixedByCategory = emptyFixed();
  let fixedTotal = 0;
  for (const category of FIXED_COST_CATEGORIES) {
    fixedByCategory[category] = roundMoney(totals.fixedByCategory[category]);
    fixedTotal += fixedByCategory[category];
  }
  fixedTotal = roundMoney(fixedTotal);
  const expense = roundMoney(supplierSpend + payroll + woltCosts + fixedTotal + otherExpense);
  const result = roundMoney(revenue - expense);
  const badges: string[] = [];
  if (!totals.hasRemarisSales) badges.push("nema Remaris prometa za ovaj tjedan");
  if (!options.woltInRemaris && !totals.hasWoltPeriod) badges.push("nema Wolt obračuna za ovaj tjedan");
  if (!totals.hasSupplierSpend && !options.locationScoped) badges.push("nema nabave za ovaj tjedan");
  if (!totals.hasPayroll) badges.push("nema troška plaća za ovaj tjedan");
  if (totals.purchaseEstimated) badges.push("procjena");
  return {
    key: week.key,
    year: week.year,
    week: week.week,
    from: week.from,
    to: week.to,
    remarisRevenue,
    remarisWoltRevenue,
    remarisGlovoRevenue,
    woltSharePct: pctOf(remarisWoltRevenue, remarisRevenue),
    woltRevenue,
    otherRevenue,
    revenue,
    supplierSpend,
    payroll,
    woltCommissionNet,
    woltCommissionGross,
    woltOtherFees,
    woltCosts,
    fixedByCategory,
    fixedTotal,
    otherExpense,
    expense,
    result,
    outputVat: roundMoney(totals.outputVat),
    inputVat: roundMoney(totals.inputVat),
    vatLiability: roundMoney(totals.outputVat - totals.inputVat),
    purchaseEstimated: totals.purchaseEstimated,
    marginPct: pctOf(result, revenue),
    foodCostPct: pctOf(supplierSpend, revenue),
    labourPct: pctOf(payroll, revenue),
    badges,
    payrollSources,
  };
}

export function currentIsoWeek(today: string, year: number): IsoWeek {
  const weeks = isoWeeksOfYear(year);
  const current = isoWeekYear(today);
  if (current.year === year) {
    return weeks.find((week) => week.week === current.week) ?? weeks[0]!;
  }
  if (year < current.year) return weeks[weeks.length - 1]!;
  return weeks[0]!;
}
