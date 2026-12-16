import { logoSrc, normalizeAccent, normalizeLogoKey } from "@/lib/brand";
import { slugify } from "@/lib/slug";

export const DEFAULT_COMMISSION_RATE = 30;
export const MAX_MONEY = 99_999_999.99;
export const MAX_ORDERS = 1_000_000;
export const MAX_RANGE_DAYS = 366;

export const ZAP_WOLT_PRESETS = [
  { name: "Zap Kitchen and Bar", slug: "zap-kitchen-and-bar", logoKey: "kitchen-bar", accentColor: "#14205A" },
  { name: "Zap Street Food", slug: "zap-street-food", logoKey: "street-food", accentColor: "#DB232F" },
  { name: "Zapalačinke", slug: "zapalacinke", logoKey: "pancakes", accentColor: "#602E25" },
] as const;

export type PayoutStatus = "PENDING" | "PAID";

export type WoltBrandView = {
  id: string;
  name: string;
  slug: string;
  logoKey: string | null;
  accentColor: string | null;
  woltVenueId: string | null;
  woltUrl: string | null;
  commissionRate: number;
  isActive: boolean;
  notes: string | null;
  locationId: string;
  locationName: string;
  grossSales: number;
  ordersCount: number;
  fees: number;
  netPayout: number;
};

export type WoltEntryView = {
  id: string;
  brandId: string;
  brandName: string;
  locationId: string | null;
  locationName: string | null;
  entryDate: string;
  ordersCount: number;
  grossSales: number;
  commissionRate: number;
  commissionAmount: number;
  promoFee: number;
  netPayout: number;
  payoutStatus: PayoutStatus;
  note: string | null;
  commissionOverridden: boolean;
};

export type WoltSummary = {
  grossSales: number;
  ordersCount: number;
  averageOrder: number;
  fees: number;
  netPayout: number;
};

export type BrandDraft = {
  name: string;
  locationId: string;
  logoKey: string | null;
  accentColor: string | null;
  woltVenueId: string | null;
  woltUrl: string | null;
  commissionRate: number;
  notes: string | null;
  isActive: boolean;
};

export type EntryDraft = {
  brandId: string;
  entryDate: string;
  ordersCount: number;
  grossSales: number;
  commissionRate: number;
  commissionAmount: number | null;
  promoFee: number;
  payoutStatus: PayoutStatus;
  note: string | null;
};

export type EntryPatch = {
  brandId?: string;
  entryDate?: string;
  ordersCount?: number;
  grossSales?: number;
  commissionRate?: number;
  commissionAmount?: number | null;
  promoFee?: number;
  payoutStatus?: PayoutStatus;
  note?: string | null;
};

const ID_PATTERN = /^[a-z0-9]{8,64}$/i;

export function toCents(value: number): number {
  return Math.round(value * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

export function moneyString(value: number): string {
  const cents = toCents(value);
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function commissionCents(grossCents: number, rate: number): number {
  const rateBasis = Math.round(rate * 100);
  return Math.round((grossCents * rateBasis) / 10000);
}

export function settleEntry(input: {
  grossSales: number;
  commissionRate: number;
  commissionAmount?: number | null;
  promoFee: number;
}): { commissionAmount: number; netPayout: number } {
  const grossCents = toCents(input.grossSales);
  const promoCents = toCents(input.promoFee);
  const commission = input.commissionAmount == null ? commissionCents(grossCents, input.commissionRate) : toCents(input.commissionAmount);
  return {
    commissionAmount: fromCents(commission),
    netPayout: fromCents(grossCents - commission - promoCents),
  };
}

export function isCommissionOverride(grossSales: number, commissionRate: number, commissionAmount: number): boolean {
  return toCents(commissionAmount) !== commissionCents(toCents(grossSales), commissionRate);
}

export function summarizeWolt(entries: Array<{ ordersCount: number; grossSales: number; commissionAmount: number; promoFee: number; netPayout: number }>): WoltSummary {
  let gross = 0;
  let orders = 0;
  let fees = 0;
  let net = 0;
  for (const entry of entries) {
    gross += toCents(entry.grossSales);
    orders += entry.ordersCount;
    fees += toCents(entry.commissionAmount) + toCents(entry.promoFee);
    net += toCents(entry.netPayout);
  }
  return {
    grossSales: fromCents(gross),
    ordersCount: orders,
    averageOrder: orders > 0 ? fromCents(Math.round(gross / orders)) : 0,
    fees: fromCents(fees),
    netPayout: fromCents(net),
  };
}

export function formatEur(value: number): string {
  const negative = value < 0;
  const [whole, fraction] = Math.abs(value).toFixed(2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${negative ? "-" : ""}${grouped},${fraction} €`;
}

export function formatIsoHr(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return `${day}.${month}.${year}.`;
}

export function parseIsoDate(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 2020 || year > 2100) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return value;
}

export function utcDate(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function utcRange(from: string, to: string): { start: Date; end: Date } {
  const [year, month, day] = to.split("-").map(Number);
  return { start: utcDate(from), end: new Date(Date.UTC(year, month - 1, day + 1)) };
}

export function inclusiveDays(from: string, to: string): number {
  return Math.round((utcDate(to).getTime() - utcDate(from).getTime()) / 86_400_000) + 1;
}

export function monthBounds(isoDay: string): { from: string; to: string } {
  const [year, month] = isoDay.split("-").map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(last).padStart(2, "0")}` };
}

export function previousMonthBounds(isoDay: string): { from: string; to: string } {
  const [year, month] = isoDay.split("-").map(Number);
  const previous = month === 1 ? `${year - 1}-12-01` : `${year}-${String(month - 1).padStart(2, "0")}-01`;
  return monthBounds(previous);
}

export function resolvePeriod(input: {
  preset?: string | null;
  from?: string | null;
  to?: string | null;
  today: string;
}): { ok: true; from: string; to: string; preset: "month" | "previous" | "custom" } | { ok: false; error: string } {
  const preset = input.preset === "previous" || input.preset === "custom" ? input.preset : "month";
  if (preset === "month") return { ok: true, ...monthBounds(input.today), preset };
  if (preset === "previous") return { ok: true, ...previousMonthBounds(input.today), preset };
  const from = input.from ? parseIsoDate(input.from) : null;
  const to = input.to ? parseIsoDate(input.to) : null;
  if (!from || !to) return { ok: false, error: "Odaberite ispravan raspon datuma." };
  if (from > to) return { ok: false, error: "Početak raspona mora biti prije kraja." };
  if (inclusiveDays(from, to) > MAX_RANGE_DAYS) return { ok: false, error: "Raspon može imati najviše 366 dana." };
  return { ok: true, from, to, preset: "custom" };
}

export function preferredWoltLocation<T extends { id: string; name: string }>(locations: T[]): T | null {
  return locations.find((location) => location.name.trim().toLocaleLowerCase("hr-HR") === "pogon") ?? locations[0] ?? null;
}

export function brandSlug(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 80) return null;
  const slug = slugify(trimmed);
  if (!slug || (slug === "tvrtka" && !/tvrtka/i.test(trimmed))) return null;
  return slug;
}

export function zapBrandRecords(locationId: string) {
  return ZAP_WOLT_PRESETS.map((preset) => ({
    locationId,
    name: preset.name,
    slug: preset.slug,
    logoKey: preset.logoKey,
    accentColor: preset.accentColor,
    commissionRate: DEFAULT_COMMISSION_RATE,
    isActive: true as const,
  }));
}

export function presetLogoSrc(logoKey: string): string | null {
  return logoSrc(logoKey);
}

function isId(value: string): boolean {
  return ID_PATTERN.test(value);
}

function readObject(input: unknown): Record<string, unknown> | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  return input as Record<string, unknown>;
}

function has(body: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key);
}

export function parseMoney(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0 || value > MAX_MONEY) return null;
    const cents = Math.round(value * 100);
    if (Math.abs(value * 100 - cents) > 1e-6) return null;
    return cents / 100;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, fraction = ""] = trimmed.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents > Math.round(MAX_MONEY * 100)) return null;
  return cents / 100;
}

export function parseRate(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0 || value > 100) return null;
    const basis = Math.round(value * 100);
    if (Math.abs(value * 100 - basis) > 1e-6 || basis > 10000) return null;
    return basis / 100;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, fraction = ""] = trimmed.split(".");
  const basis = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (basis > 10000) return null;
  return basis / 100;
}

export function parseOrders(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isInteger(value) || value < 0 || value > MAX_ORDERS) return null;
    return value;
  }
  if (typeof value !== "string" || !/^\d{1,7}$/.test(value.trim())) return null;
  const orders = Number(value.trim());
  return orders <= MAX_ORDERS ? orders : null;
}

function parseOptionalText(value: unknown, max: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > max) return undefined;
  return trimmed;
}

function parseUrl(value: unknown): string | null | undefined {
  const text = parseOptionalText(value, 300);
  if (text === undefined || text === null) return text;
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    return text;
  } catch {
    return undefined;
  }
}

function parseLogo(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") return undefined;
  return normalizeLogoKey(value);
}

function parseAccent(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || (typeof value === "string" && !value.trim())) return null;
  if (typeof value !== "string") return undefined;
  return normalizeAccent(value);
}

export function readBrandPost(input: unknown): { kind: "setup"; locationId: string } | { kind: "create"; value: BrandDraft } | { kind: "error"; error: string } {
  const body = readObject(input);
  if (!body) return { kind: "error", error: "Provjerite unesene podatke." };
  if (body.preset === "zap") {
    const locationId = typeof body.locationId === "string" ? body.locationId.trim() : "";
    if (!isId(locationId)) return { kind: "error", error: "Odaberite lokaciju." };
    return { kind: "setup", locationId };
  }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2 || name.length > 80) return { kind: "error", error: "Naziv brenda mora imati 2 do 80 znakova." };
  const locationId = typeof body.locationId === "string" ? body.locationId.trim() : "";
  if (!isId(locationId)) return { kind: "error", error: "Odaberite lokaciju." };
  const logoKey = parseLogo(has(body, "logoKey") ? body.logoKey : undefined);
  if (has(body, "logoKey") && logoKey === null && body.logoKey !== null && body.logoKey !== "") {
    return { kind: "error", error: "Znak nije prepoznat." };
  }
  if (logoKey === undefined && has(body, "logoKey") && body.logoKey !== null && body.logoKey !== "") {
    return { kind: "error", error: "Znak nije prepoznat." };
  }
  const accentColor = parseAccent(has(body, "accentColor") ? body.accentColor : undefined);
  if (has(body, "accentColor") && accentColor === null && typeof body.accentColor === "string" && body.accentColor.trim()) {
    return { kind: "error", error: "Boja mora biti u obliku #RRGGBB." };
  }
  if (accentColor === undefined && has(body, "accentColor") && body.accentColor !== null && body.accentColor !== "") {
    return { kind: "error", error: "Boja mora biti u obliku #RRGGBB." };
  }
  const woltUrl = parseUrl(has(body, "woltUrl") ? body.woltUrl : undefined);
  if (has(body, "woltUrl") && woltUrl === undefined) return { kind: "error", error: "Poveznica na Wolt nije ispravna." };
  const venue = parseOptionalText(has(body, "woltVenueId") ? body.woltVenueId : undefined, 80);
  if (has(body, "woltVenueId") && venue === undefined) return { kind: "error", error: "Wolt venue ID može imati najviše 80 znakova." };
  const notes = parseOptionalText(has(body, "notes") ? body.notes : undefined, 500);
  if (has(body, "notes") && notes === undefined) return { kind: "error", error: "Bilješka može imati najviše 500 znakova." };
  const commissionRate = body.commissionRate === undefined || body.commissionRate === "" ? DEFAULT_COMMISSION_RATE : parseRate(body.commissionRate);
  if (commissionRate === null) return { kind: "error", error: "Provizija mora biti između 0 i 100." };
  const isActive = body.isActive === undefined ? true : body.isActive === true;
  if (body.isActive !== undefined && body.isActive !== true && body.isActive !== false) {
    return { kind: "error", error: "Status brenda nije ispravan." };
  }
  return {
    kind: "create",
    value: {
      name,
      locationId,
      logoKey: logoKey ?? null,
      accentColor: accentColor ?? null,
      woltVenueId: venue ?? null,
      woltUrl: woltUrl ?? null,
      commissionRate,
      notes: notes ?? null,
      isActive,
    },
  };
}

export function readBrandPatch(input: unknown): { ok: true; value: Partial<BrandDraft> } | { ok: false; error: string } {
  const body = readObject(input);
  if (!body) return { ok: false, error: "Provjerite unesene podatke." };
  const patch: Partial<BrandDraft> = {};
  if (has(body, "name")) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 2 || name.length > 80) return { ok: false, error: "Naziv brenda mora imati 2 do 80 znakova." };
    patch.name = name;
  }
  if (has(body, "locationId")) {
    const locationId = typeof body.locationId === "string" ? body.locationId.trim() : "";
    if (!isId(locationId)) return { ok: false, error: "Odaberite lokaciju." };
    patch.locationId = locationId;
  }
  if (has(body, "logoKey")) {
    const logoKey = parseLogo(body.logoKey);
    if (logoKey === undefined || (logoKey === null && body.logoKey !== null && body.logoKey !== "")) {
      return { ok: false, error: "Znak nije prepoznat." };
    }
    patch.logoKey = logoKey;
  }
  if (has(body, "accentColor")) {
    const accentColor = parseAccent(body.accentColor);
    if (accentColor === undefined || (accentColor === null && typeof body.accentColor === "string" && body.accentColor.trim())) {
      return { ok: false, error: "Boja mora biti u obliku #RRGGBB." };
    }
    patch.accentColor = accentColor;
  }
  if (has(body, "woltVenueId")) {
    const venue = parseOptionalText(body.woltVenueId, 80);
    if (venue === undefined) return { ok: false, error: "Wolt venue ID može imati najviše 80 znakova." };
    patch.woltVenueId = venue;
  }
  if (has(body, "woltUrl")) {
    const woltUrl = parseUrl(body.woltUrl);
    if (woltUrl === undefined) return { ok: false, error: "Poveznica na Wolt nije ispravna." };
    patch.woltUrl = woltUrl;
  }
  if (has(body, "commissionRate")) {
    const commissionRate = parseRate(body.commissionRate);
    if (commissionRate === null) return { ok: false, error: "Provizija mora biti između 0 i 100." };
    patch.commissionRate = commissionRate;
  }
  if (has(body, "notes")) {
    const notes = parseOptionalText(body.notes, 500);
    if (notes === undefined) return { ok: false, error: "Bilješka može imati najviše 500 znakova." };
    patch.notes = notes;
  }
  if (has(body, "isActive")) {
    if (body.isActive !== true && body.isActive !== false) return { ok: false, error: "Status brenda nije ispravan." };
    patch.isActive = body.isActive;
  }
  if (Object.keys(patch).length === 0) return { ok: false, error: "Nema izmjena." };
  return { ok: true, value: patch };
}

export function readEntryCreate(input: unknown): { ok: true; value: EntryDraft } | { ok: false; error: string } {
  const body = readObject(input);
  if (!body) return { ok: false, error: "Provjerite unesene podatke." };
  const brandId = typeof body.brandId === "string" ? body.brandId.trim() : "";
  if (!isId(brandId)) return { ok: false, error: "Odaberite brend." };
  const entryDate = typeof body.entryDate === "string" ? parseIsoDate(body.entryDate) : null;
  if (!entryDate) return { ok: false, error: "Datum nije ispravan." };
  const ordersCount = parseOrders(body.ordersCount);
  if (ordersCount === null) return { ok: false, error: "Broj narudžbi mora biti cijeli broj od 0 naviše." };
  const grossSales = parseMoney(body.grossSales);
  if (grossSales === null) return { ok: false, error: "Bruto promet nije ispravan." };
  const commissionRate = body.commissionRate === undefined || body.commissionRate === "" ? DEFAULT_COMMISSION_RATE : parseRate(body.commissionRate);
  if (commissionRate === null) return { ok: false, error: "Provizija mora biti između 0 i 100." };
  let commissionAmount: number | null = null;
  if (has(body, "commissionAmount") && body.commissionAmount !== null && body.commissionAmount !== "") {
    commissionAmount = parseMoney(body.commissionAmount);
    if (commissionAmount === null) return { ok: false, error: "Iznos provizije nije ispravan." };
  }
  const promoFee = body.promoFee === undefined || body.promoFee === "" ? 0 : parseMoney(body.promoFee);
  if (promoFee === null) return { ok: false, error: "Promo trošak nije ispravan." };
  const payoutStatus = body.payoutStatus === undefined ? "PENDING" : body.payoutStatus === "PAID" || body.payoutStatus === "PENDING" ? body.payoutStatus : null;
  if (!payoutStatus) return { ok: false, error: "Status isplate nije ispravan." };
  const note = parseOptionalText(has(body, "note") ? body.note : undefined, 500);
  if (has(body, "note") && note === undefined) return { ok: false, error: "Bilješka može imati najviše 500 znakova." };
  return {
    ok: true,
    value: { brandId, entryDate, ordersCount, grossSales, commissionRate, commissionAmount, promoFee, payoutStatus, note: note ?? null },
  };
}

export function readEntryPatch(input: unknown): { ok: true; value: EntryPatch } | { ok: false; error: string } {
  const body = readObject(input);
  if (!body) return { ok: false, error: "Provjerite unesene podatke." };
  const patch: EntryPatch = {};
  if (has(body, "brandId")) {
    const brandId = typeof body.brandId === "string" ? body.brandId.trim() : "";
    if (!isId(brandId)) return { ok: false, error: "Odaberite brend." };
    patch.brandId = brandId;
  }
  if (has(body, "entryDate")) {
    const entryDate = typeof body.entryDate === "string" ? parseIsoDate(body.entryDate) : null;
    if (!entryDate) return { ok: false, error: "Datum nije ispravan." };
    patch.entryDate = entryDate;
  }
  if (has(body, "ordersCount")) {
    const ordersCount = parseOrders(body.ordersCount);
    if (ordersCount === null) return { ok: false, error: "Broj narudžbi mora biti cijeli broj od 0 naviše." };
    patch.ordersCount = ordersCount;
  }
  if (has(body, "grossSales")) {
    const grossSales = parseMoney(body.grossSales);
    if (grossSales === null) return { ok: false, error: "Bruto promet nije ispravan." };
    patch.grossSales = grossSales;
  }
  if (has(body, "commissionRate")) {
    const commissionRate = parseRate(body.commissionRate);
    if (commissionRate === null) return { ok: false, error: "Provizija mora biti između 0 i 100." };
    patch.commissionRate = commissionRate;
  }
  if (has(body, "commissionAmount")) {
    if (body.commissionAmount === null || body.commissionAmount === "") patch.commissionAmount = null;
    else {
      const commissionAmount = parseMoney(body.commissionAmount);
      if (commissionAmount === null) return { ok: false, error: "Iznos provizije nije ispravan." };
      patch.commissionAmount = commissionAmount;
    }
  }
  if (has(body, "promoFee")) {
    const promoFee = body.promoFee === "" ? 0 : parseMoney(body.promoFee);
    if (promoFee === null) return { ok: false, error: "Promo trošak nije ispravan." };
    patch.promoFee = promoFee;
  }
  if (has(body, "payoutStatus")) {
    if (body.payoutStatus !== "PENDING" && body.payoutStatus !== "PAID") return { ok: false, error: "Status isplate nije ispravan." };
    patch.payoutStatus = body.payoutStatus;
  }
  if (has(body, "note")) {
    const note = parseOptionalText(body.note, 500);
    if (note === undefined) return { ok: false, error: "Bilješka može imati najviše 500 znakova." };
    patch.note = note;
  }
  if (Object.keys(patch).length === 0) return { ok: false, error: "Nema izmjena." };
  return { ok: true, value: patch };
}

function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll("\"", "\"\"")}"`;
}

function csvMoney(value: number): string {
  return csvCell(moneyString(value).replace(".", ","));
}

export function woltCsv(rows: WoltEntryView[]): string {
  const lines = ["datum,brend,lokacija,narudzbe,bruto_eur,provizija_posto,provizija_eur,promo_eur,neto_eur,status,biljeska"];
  for (const row of rows) {
    lines.push(
      [
        csvCell(row.entryDate),
        csvCell(row.brandName),
        csvCell(row.locationName ?? ""),
        csvCell(String(row.ordersCount)),
        csvMoney(row.grossSales),
        csvMoney(row.commissionRate),
        csvMoney(row.commissionAmount),
        csvMoney(row.promoFee),
        csvMoney(row.netPayout),
        csvCell(row.payoutStatus === "PAID" ? "Isplaćeno" : "Na čekanju"),
        csvCell(row.note ?? ""),
      ].join(","),
    );
  }
  return lines.join("\n");
}

export function payoutLabel(status: PayoutStatus): string {
  return status === "PAID" ? "Isplaćeno" : "Na čekanju";
}
