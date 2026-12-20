export const ACCOUNTING_SECTIONS = ["attendance", "summary", "leave", "documents"] as const;
export type AccountingSection = (typeof ACCOUNTING_SECTIONS)[number];

export const ACCOUNTING_SECTION_LABELS: Record<AccountingSection, string> = {
  attendance: "Evidencija radnog vremena (NN 55/2024)",
  summary: "Sažetak sati i odsustava",
  leave: "Odobreni zahtjevi i doznake",
  documents: "Poslovni dokumenti i Računi (izvan e-Računa)",
};

export const ACCOUNTING_FORBIDDEN_ERROR = "Nemate ovlast za paket za knjigovodstvo.";
export const ACCOUNTING_UNAUTH_ERROR = "Prijava je obavezna.";

export type AccountingSectionFlags = Record<AccountingSection, boolean>;

export function defaultAccountingSections(): AccountingSectionFlags {
  return { attendance: true, summary: true, leave: true, documents: true };
}

export function parseAccountingSections(input: {
  attendance?: string | null;
  summary?: string | null;
  leave?: string | null;
  documents?: string | null;
}): AccountingSectionFlags {
  const flag = (value: string | null | undefined, fallback: boolean) => {
    if (value === null || value === undefined || value === "") return fallback;
    return value === "1" || value === "on" || value === "true";
  };
  return {
    attendance: flag(input.attendance, true),
    summary: flag(input.summary, true),
    leave: flag(input.leave, true),
    documents: flag(input.documents, true),
  };
}

export function parseYearMonth(yearRaw: string | null, monthRaw: string | null, fallback: { year: number; month: number }) {
  const year = Number(yearRaw ?? fallback.year);
  const month = Number(monthRaw ?? fallback.month);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  return { year, month };
}

export function accountingZipFileName(companyName: string, year: number, month: number): string {
  const slug = companyName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24) || "TVRTKA";
  const prefix = slug.includes("PONGRAC") ? "PONGRAC" : slug;
  return `${prefix}_LIMANI_${year}-${String(month).padStart(2, "0")}.zip`;
}

export function selectedSectionList(flags: AccountingSectionFlags): AccountingSection[] {
  return ACCOUNTING_SECTIONS.filter((section) => flags[section]);
}

export function sanitizeZipPath(folder: string, fileName: string): string {
  const safeFolder = folder.replaceAll("\\", "/").replace(/\.\./g, "").replace(/^\/+|\/+$/g, "");
  const safeName = fileName.replaceAll("\\", "/").split("/").pop()?.replace(/[\u0000-\u001f<>:"|?*]/g, "_") || "datoteka";
  return `${safeFolder}/${safeName}`;
}

export function buildLimaniReadme(input: {
  companyName: string;
  period: string;
  locationName: string;
  generatedAt: string;
  employeeCount: number;
  files: string[];
  notes: string[];
}): string {
  const lines = [
    "PAKET ZA KNJIGOVODSTVO — LIMANI d.o.o.",
    "",
    `Tvrtka: ${input.companyName}`,
    "OIB: nije upisan u evidenciji tvrtke",
    `Lokacija: ${input.locationName}`,
    `Razdoblje: ${input.period}`,
    `Knjigovodstvo: LIMANI d.o.o. (Ivan Parčina)`,
    `Generirano: ${input.generatedAt}`,
    `Broj zaposlenika s evidencijom: ${input.employeeCount}`,
    "",
    "Uključene datoteke:",
    ...input.files.map((file) => `- ${file}`),
  ];
  if (input.notes.length > 0) {
    lines.push("", "Napomene:");
    for (const note of input.notes) lines.push(`- ${note}`);
  }
  lines.push("", "Paket je interno generiran u ZAP Manageru. Provjerite evidencije prije predaje.");
  return `${lines.join("\n")}\n`;
}
