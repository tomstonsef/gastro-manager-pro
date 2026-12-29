export const SUPPLIER_SPEND_SOURCES = ["REMARIS_AUTO", "REMARIS_UPLOAD", "MANUAL"] as const;
export type SupplierSpendSource = (typeof SUPPLIER_SPEND_SOURCES)[number];

export const SUPPLIER_SPEND_FORBIDDEN = "Nemate ovlast za potrošnju dobavljača.";
export const SUPPLIER_SPEND_UNAUTH = "Prijava je obavezna.";
export const SUPPLIER_SPEND_MAX_BYTES = 8 * 1024 * 1024;
export const SUPPLIER_SPEND_MAX_ROWS = 5000;

export const MONTH_LABELS_HR = [
  "Siječanj",
  "Veljača",
  "Ožujak",
  "Travanj",
  "Svibanj",
  "Lipanj",
  "Srpanj",
  "Kolovoz",
  "Rujan",
  "Listopad",
  "Studeni",
  "Prosinac",
] as const;

export type SpendPeriod = { year: number; month: number };

export type SpendEntryInput = {
  supplierName: string;
  entryDate: string;
  documentNumber: string;
  documentType?: string;
  warehouseGroup?: string | null;
  netAmount?: number | null;
  vatAmount?: number | null;
  /** Remaris Ukupno is net (bez PDV-a). Kept for older payloads; treated as net when netAmount is omitted. */
  grossAmount?: number | null;
  notes?: string | null;
  sourceRef?: string | null;
};

export type ParsedSpendRow = {
  supplierName: string;
  entryDate: string;
  documentNumber: string;
  documentType: string;
  warehouseGroup: string | null;
  netAmount: number;
  vatAmount: number;
  grossAmount: number;
  vatSplitKnown: boolean;
  notes: string | null;
  sourceRef: string;
};

export function isSupplierSpendSource(value: string): value is SupplierSpendSource {
  return (SUPPLIER_SPEND_SOURCES as readonly string[]).includes(value);
}

export function parseYearMonth(yearRaw: unknown, monthRaw: unknown, fallback: SpendPeriod): SpendPeriod | null {
  const year = yearRaw === null || yearRaw === undefined || yearRaw === "" ? fallback.year : Number(yearRaw);
  const month = monthRaw === null || monthRaw === undefined || monthRaw === "" ? fallback.month : Number(monthRaw);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  return { year, month };
}

export function previousPeriod(period: SpendPeriod): SpendPeriod {
  if (period.month === 1) return { year: period.year - 1, month: 12 };
  return { year: period.year, month: period.month - 1 };
}

export function nextPeriod(period: SpendPeriod): SpendPeriod {
  if (period.month === 12) return { year: period.year + 1, month: 1 };
  return { year: period.year, month: period.month + 1 };
}

export function periodLabel(period: SpendPeriod): string {
  return `${MONTH_LABELS_HR[period.month - 1]} ${period.year}`;
}

export function padMonth(month: number): string {
  return String(month).padStart(2, "0");
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function parseSpendMoney(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || Math.abs(value) > 99_999_999.99) return null;
    return roundMoney(value);
  }
  if (typeof value !== "string") return null;
  let trimmed = value.trim().replace(/\s/g, "").replace("€", "");
  if (!trimmed) return null;
  if (trimmed.includes(",") && trimmed.includes(".")) trimmed = trimmed.replaceAll(".", "").replace(",", ".");
  else trimmed = trimmed.replace(",", ".");
  if (!/^-?\d{1,8}(\.\d{1,4})?$/.test(trimmed)) return null;
  const amount = Number(trimmed);
  if (!Number.isFinite(amount) || Math.abs(amount) > 99_999_999.99) return null;
  return roundMoney(amount);
}

export function parseSpendDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value > 20000 && value < 80000) return excelSerialToIso(value);
    return null;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return validIsoDate(iso[1], iso[2], iso[3]);
  const hr = trimmed.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})\.?$/);
  if (hr) return validIsoDate(hr[3], hr[2].padStart(2, "0"), hr[1].padStart(2, "0"));
  const serial = Number(trimmed.replace(",", "."));
  if (Number.isFinite(serial) && serial > 20000 && serial < 80000) return excelSerialToIso(serial);
  return null;
}

function validIsoDate(year: string, month: string, day: string): string | null {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${year}-${month}-${day}`;
}

export function excelSerialToIso(serial: number): string | null {
  const utc = Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000;
  const date = new Date(utc);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

export function isoToUtcDate(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

export function dateToIso(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function formatHrDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}.${month}.${year}.`;
}

export function formatEur(value: number): string {
  const negative = value < 0;
  const [whole, fraction] = Math.abs(value).toFixed(2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${negative ? "-" : ""}${grouped},${fraction} €`;
}

export function formatPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toLocaleString("hr-HR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
}

export function deltaPct(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return roundMoney(((current - previous) / Math.abs(previous)) * 100);
}

export function sharePct(part: number, total: number): number {
  if (total === 0) return 0;
  return roundMoney((part / total) * 100);
}

export function normalizeSupplierName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function supplierMatchKey(value: string): string {
  return normalizeSupplierName(value).toLocaleLowerCase("hr-HR");
}

export function buildSourceRef(input: {
  supplierName: string;
  documentNumber: string;
  entryDate: string;
  grossAmount?: number;
  netAmount?: number;
}): string {
  const supplier = supplierMatchKey(input.supplierName);
  const doc = input.documentNumber.trim().toLocaleLowerCase("hr-HR");
  const net = roundMoney(input.netAmount ?? input.grossAmount ?? 0).toFixed(2);
  return `${supplier}|${doc}|${input.entryDate}|${net}`.slice(0, 240);
}

export function completeAmounts(input: {
  netAmount?: number | null;
  vatAmount?: number | null;
  grossAmount?: number | null;
}): { netAmount: number; vatAmount: number; grossAmount: number; vatSplitKnown: boolean } {
  const netParsed = input.netAmount === null || input.netAmount === undefined ? null : roundMoney(input.netAmount);
  const vatParsed = input.vatAmount === null || input.vatAmount === undefined ? null : roundMoney(input.vatAmount);
  const grossParsed = input.grossAmount === null || input.grossAmount === undefined ? null : roundMoney(input.grossAmount);
  // Remaris Ukupno is net. A lone grossAmount/Ukupno is the net amount, not a VAT-inclusive total.
  const netAmount = netParsed ?? grossParsed;
  if (netAmount === null) return { netAmount: 0, vatAmount: 0, grossAmount: 0, vatSplitKnown: false };
  if (vatParsed !== null) {
    return { netAmount, vatAmount: vatParsed, grossAmount: roundMoney(netAmount + vatParsed), vatSplitKnown: true };
  }
  if (grossParsed !== null && netParsed !== null && grossParsed !== netParsed) {
    return {
      netAmount: netParsed,
      vatAmount: roundMoney(grossParsed - netParsed),
      grossAmount: grossParsed,
      vatSplitKnown: true,
    };
  }
  return { netAmount, vatAmount: 0, grossAmount: netAmount, vatSplitKnown: false };
}

export function normalizeEntry(raw: SpendEntryInput, fallbackDate?: string): ParsedSpendRow | { error: string } {
  const supplierName = normalizeSupplierName(String(raw.supplierName ?? ""));
  if (supplierName.length < 1) return { error: "Naziv dobavljača je obavezan." };
  const documentNumber = String(raw.documentNumber ?? "").trim();
  if (!documentNumber) return { error: "Broj dokumenta je obavezan." };
  const entryDate = parseSpendDate(raw.entryDate) ?? (fallbackDate && parseSpendDate(fallbackDate)) ?? null;
  if (!entryDate) return { error: `Datum dokumenta nije ispravan (${documentNumber}).` };
  const grossAmount = raw.grossAmount === null || raw.grossAmount === undefined || raw.grossAmount === ("" as unknown)
    ? null
    : parseSpendMoney(raw.grossAmount);
  const netParsed = raw.netAmount === null || raw.netAmount === undefined || raw.netAmount === ("" as unknown)
    ? null
    : parseSpendMoney(raw.netAmount);
  const vatParsed = raw.vatAmount === null || raw.vatAmount === undefined || raw.vatAmount === ("" as unknown)
    ? null
    : parseSpendMoney(raw.vatAmount);
  if (raw.grossAmount !== null && raw.grossAmount !== undefined && String(raw.grossAmount) !== "" && grossAmount === null) {
    return { error: `Iznos nije ispravan (${documentNumber}).` };
  }
  if (netParsed === null && grossAmount === null) return { error: `Nedostaje neto iznos (${documentNumber}).` };
  if (raw.netAmount !== null && raw.netAmount !== undefined && String(raw.netAmount) !== "" && netParsed === null) {
    return { error: `Neto iznos nije ispravan (${documentNumber}).` };
  }
  if (raw.vatAmount !== null && raw.vatAmount !== undefined && String(raw.vatAmount) !== "" && vatParsed === null) {
    return { error: `PDV iznos nije ispravan (${documentNumber}).` };
  }
  const amounts = completeAmounts({ netAmount: netParsed, vatAmount: vatParsed, grossAmount });
  const documentType = String(raw.documentType ?? "PRIMKA").trim() || "PRIMKA";
  const warehouseGroup = raw.warehouseGroup ? String(raw.warehouseGroup).trim() || null : null;
  const notes = raw.notes ? String(raw.notes).trim() || null : null;
  const sourceRef = raw.sourceRef?.trim()
    || buildSourceRef({ supplierName, documentNumber, entryDate, netAmount: amounts.netAmount });
  return {
    supplierName,
    entryDate,
    documentNumber,
    documentType: documentType.slice(0, 40),
    warehouseGroup: warehouseGroup ? warehouseGroup.slice(0, 80) : null,
    netAmount: amounts.netAmount,
    vatAmount: amounts.vatAmount,
    grossAmount: amounts.grossAmount,
    vatSplitKnown: amounts.vatSplitKnown,
    notes: notes ? notes.slice(0, 500) : null,
    sourceRef: sourceRef.slice(0, 240),
  };
}

const HEADER_ALIASES: Record<string, string[]> = {
  supplierName: ["dobavljac", "dobavljač", "supplier", "partner", "naziv dobavljaca", "naziv dobavljača", "naziv", "vendor"],
  entryDate: ["datum", "date", "datum dokumenta", "datum primke", "datum racuna", "datum računa", "entrydate"],
  documentNumber: ["broj dokumenta", "broj", "dokument", "primka", "racun", "račun", "documentnumber", "document", "broj racuna", "broj računa", "invoice"],
  documentType: ["tip", "vrsta", "documenttype", "tip dokumenta", "vrsta dokumenta"],
  warehouseGroup: ["skladiste", "skladište", "warehouse", "grupa", "remaris grupa", "warehousegroup"],
  netAmount: ["neto", "net", "iznos bez pdv", "osnovica", "netamount", "neto eur", "neto (€)"],
  vatAmount: ["pdv", "vat", "porez", "vatamount", "pdv eur", "pdv (€)"],
  grossAmount: ["bruto", "gross", "ukupno", "iznos", "ukupno bruto", "grossamount", "bruto eur", "bruto (€)", "ukupno (€)"],
  notes: ["napomena", "notes", "biljeska", "bilješka", "opis"],
  sourceRef: ["sourceref", "kljuc", "ključ", "id"],
  temelj: ["temelj", "osnova", "temelj dokumenta"],
  paymentMethod: ["nacin placanja", "način plaćanja", "placanje", "plaćanje", "payment"],
  rabat: ["rabat", "popust", "discount"],
};

function foldHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function mapSpreadsheetHeaders(headers: string[]): Record<string, number> {
  const mapped: Record<string, number> = {};
  headers.forEach((header, index) => {
    const folded = foldHeader(header);
    if (!folded) return;
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      if (mapped[field] !== undefined) continue;
      if (aliases.some((alias) => foldHeader(alias) === folded)) mapped[field] = index;
    }
  });
  return mapped;
}

export function rowsToSpendEntries(rows: string[][]): { entries: SpendEntryInput[]; error?: string } {
  if (rows.length === 0) return { entries: [], error: "Datoteka je prazna." };
  let headerIndex = 0;
  let headers = mapSpreadsheetHeaders(rows[0] ?? []);
  if (headers.supplierName === undefined || headers.grossAmount === undefined) {
    const found = rows.findIndex((row, index) => {
      if (index > 12) return false;
      const mapped = mapSpreadsheetHeaders(row);
      return mapped.supplierName !== undefined && (mapped.grossAmount !== undefined || mapped.netAmount !== undefined);
    });
    if (found < 0) return { entries: [], error: "U datoteci nisu pronađeni stupci dobavljača i iznosa." };
    headerIndex = found;
    headers = mapSpreadsheetHeaders(rows[found] ?? []);
  }
  if (headers.supplierName === undefined) return { entries: [], error: "Nedostaje stupac dobavljača." };
  if (headers.grossAmount === undefined && headers.netAmount === undefined) {
    return { entries: [], error: "Nedostaje stupac bruto ili neto iznosa." };
  }
  const entries: SpendEntryInput[] = [];
  for (let i = headerIndex + 1; i < rows.length; i += 1) {
    const row = rows[i] ?? [];
    const supplierName = String(row[headers.supplierName] ?? "").trim();
    if (!supplierName) continue;
    if (/^(ukupno|total|sveukupno)$/i.test(supplierName)) continue;
    const grossRaw = headers.grossAmount !== undefined ? row[headers.grossAmount] : row[headers.netAmount!];
    const netRaw = headers.netAmount !== undefined ? row[headers.netAmount] : undefined;
    const vatRaw = headers.vatAmount !== undefined ? row[headers.vatAmount] : undefined;
    const grossAmount = parseSpendMoney(grossRaw);
    const netAmount = netRaw === undefined || netRaw === "" ? null : parseSpendMoney(netRaw);
    const vatAmount = vatRaw === undefined || vatRaw === "" ? null : parseSpendMoney(vatRaw);
    const resolvedNet = netAmount ?? grossAmount;
    if (resolvedNet === null) continue;
    const extraNotes = [
      headers.temelj !== undefined ? String(row[headers.temelj] ?? "").trim() : "",
      headers.paymentMethod !== undefined ? String(row[headers.paymentMethod] ?? "").trim() : "",
      headers.rabat !== undefined && String(row[headers.rabat] ?? "").trim() ? `Rabat ${String(row[headers.rabat]).trim()}` : "",
    ].filter(Boolean);
    const notesRaw = headers.notes !== undefined ? String(row[headers.notes] ?? "").trim() : "";
    entries.push({
      supplierName,
      entryDate: headers.entryDate !== undefined ? String(row[headers.entryDate] ?? "") : "",
      documentNumber: headers.documentNumber !== undefined ? String(row[headers.documentNumber] ?? "").trim() || `RED-${i}` : `RED-${i}`,
      documentType: headers.documentType !== undefined ? String(row[headers.documentType] ?? "") : "PRIMKA",
      warehouseGroup: headers.warehouseGroup !== undefined ? String(row[headers.warehouseGroup] ?? "") : null,
      netAmount: resolvedNet,
      vatAmount,
      grossAmount: vatAmount !== null ? roundMoney(resolvedNet + vatAmount) : resolvedNet,
      notes: notesRaw || extraNotes.join(" · ") || null,
      sourceRef: headers.sourceRef !== undefined ? String(row[headers.sourceRef] ?? "") : null,
    });
  }
  if (entries.length === 0) return { entries: [], error: "U datoteci nema redaka s potrošnjom." };
  if (entries.length > SUPPLIER_SPEND_MAX_ROWS) return { entries: [], error: `Datoteka ima više od ${SUPPLIER_SPEND_MAX_ROWS} redaka.` };
  return { entries };
}

export function exportFileName(year: number, month: number): string {
  return `potrosnja-dobavljaca-${year}-${padMonth(month)}.xlsx`;
}

export function currentSpendPeriod(todayIso: string): SpendPeriod {
  const [year, month] = todayIso.split("-").map(Number);
  return { year, month };
}

export type SpendEntryView = {
  id: string;
  supplierId: string | null;
  supplierName: string;
  year: number;
  month: number;
  entryDate: string;
  documentNumber: string;
  documentType: string;
  warehouseGroup: string | null;
  netAmount: number;
  vatAmount: number;
  grossAmount: number;
  notes: string | null;
  source: string;
  sourceRef: string | null;
  importedAt: string;
};

export type SpendSupplierView = {
  supplierName: string;
  supplierId: string | null;
  entryCount: number;
  netTotal: number;
  vatTotal: number;
  grossTotal: number;
  sharePct: number;
  prevGrossTotal: number;
  deltaPct: number | null;
  entries: SpendEntryView[];
};

export type SpendBundle = {
  period: SpendPeriod;
  totals: {
    supplierCount: number;
    entryCount: number;
    netTotal: number;
    vatTotal: number;
    grossTotal: number;
    prevGrossTotal: number;
    deltaPct: number | null;
  };
  suppliers: SpendSupplierView[];
  availableMonths: SpendPeriod[];
  lastImportedAt: string | null;
};
