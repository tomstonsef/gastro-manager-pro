export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const DOCUMENT_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", XLSX_MIME]);
export const DOCUMENT_ACCEPT = "application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.xlsx,image/jpeg,image/png,image/webp";
export const DOCUMENT_TYPE_ERROR = "Dozvoljeni su PDF, XLSX, JPG, PNG i WEBP do 4 MB.";
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
export const EXPIRY_WARNING_DAYS = 30;
export const RESTRICTED_DOCUMENT_LABEL = "Samo vlasnik i voditelj";
export const EMPLOYEE_DOCUMENT_PASSWORD_NOTICE =
  "Zaštita osobnih podataka: svaki dokument koji preuzmete automatski je zaštićen lozinkom — za otvaranje upišite svoj OIB (11 znamenki).";

export const SHIFT_LABELS = {
  WORK: "Radna smjena",
  DAY_OFF: "Slobodan dan",
  ANNUAL_LEAVE: "Godišnji odmor",
  SICK: "Bolovanje",
  UNPAID_LEAVE: "Neplaćeni dopust",
} as const;

export const DOCUMENT_LABELS = {
  SANITARNA: "Sanitarna iskaznica",
  UGOVOR_RAD: "Ugovor o radu",
  UGOVOR_NAJAM: "Ugovor o najmu",
  UGOVOR_DOBAVLJAC: "Ugovor s dobavljačem",
  RACUN_DOBAVLJAC: "Račun dobavljača",
  REZIJE: "Režije",
  ATEST_DOZVOLA: "Atesti i dozvole",
  EVIDENCIJA_RADA: "Evidencija radnog vremena",
  OSTALO: "Ostalo",
  EMPLOYMENT_CONTRACT: "Ugovor o radu (ranije)",
  CONTRACT_ANNEX: "Aneks ugovora",
  PERSONAL: "Osobna dokumentacija",
  WORK_PERMIT: "Dozvola za rad i boravak",
  CERTIFICATE: "Potvrda ili certifikat",
  SANITARY: "Sanitarna potvrda",
  HACCP: "HACCP dokumentacija",
  ATEST: "Atest",
  DECISION: "Rješenje",
  PERMIT: "Dozvola",
  INSPECTION: "Inspekcijski dokument",
  SUPPLIER_CONTRACT: "Ugovor s dobavljačem (ranije)",
  OTHER: "Ostalo (ranije)",
} as const;

export const SANITARY_CATEGORIES = ["SANITARNA", "SANITARY"] as const;

function xlsxFallback(mime: string, fileName?: string): boolean {
  const looseMime = !mime || mime === "application/octet-stream";
  return looseMime && !!fileName && fileName.toLowerCase().endsWith(".xlsx");
}

export function resolvedDocumentMime(mime: string, fileName = ""): string {
  if (DOCUMENT_MIME.has(mime)) return mime;
  if (xlsxFallback(mime, fileName)) return XLSX_MIME;
  return mime;
}

export function isAllowedDocument(mime: string, size: number, fileName?: string): boolean {
  if (size <= 0 || size > MAX_DOCUMENT_BYTES) return false;
  return DOCUMENT_MIME.has(mime) || xlsxFallback(mime, fileName);
}

export function restrictedFlagFromForm(values: Array<FormDataEntryValue | string | null | undefined>): boolean {
  return values.some((value) => {
    const raw = String(value ?? "").trim().toLowerCase();
    return raw === "1" || raw === "on" || raw === "true";
  });
}

export function minutesBetween(startedAt: Date, endedAt: Date): number {
  const minutes = Math.round((endedAt.getTime() - startedAt.getTime()) / 60000);
  return minutes > 0 ? minutes : 0;
}

export function formatMinutes(total: number): string {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return `${hours} h ${String(minutes).padStart(2, "0")} min`;
}

export function mondayOf(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  const day = date.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  date.setUTCDate(date.getUTCDate() + diff);
  return date.toISOString().slice(0, 10);
}

export function monthBounds(isoDate: string): { start: string; next: string } {
  const match = /^(\d{4})-(\d{2})/.exec(isoDate);
  if (!match) return { start: isoDate, next: isoDate };
  const year = Number(match[1]);
  const month = Number(match[2]);
  const start = `${match[1]}-${match[2]}-01`;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  return { start, next: `${nextYear}-${String(nextMonth).padStart(2, "0")}-01` };
}

export function daysUntil(start: string, endExclusive: string): string[] {
  const days: string[] = [];
  let cursor = start;
  while (cursor < endExclusive && days.length < 40) {
    days.push(cursor);
    cursor = addIsoDays(cursor, 1);
  }
  return days;
}

export function addIsoDays(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function daysUntilExpiry(expiresOn: Date | null, now: Date): number | null {
  if (!expiresOn) return null;
  const end = Date.parse(`${expiresOn.toISOString().slice(0, 10)}T00:00:00Z`);
  const today = Date.parse(`${zagrebDay(now)}T00:00:00Z`);
  if (Number.isNaN(end) || Number.isNaN(today)) return null;
  return Math.round((end - today) / 86400000);
}

export function expiryState(expiresOn: Date | null, now: Date, warningDays = EXPIRY_WARNING_DAYS): "none" | "soon" | "expired" {
  const diff = daysUntilExpiry(expiresOn, now);
  if (diff === null) return "none";
  if (diff < 0) return "expired";
  if (diff <= warningDays) return "soon";
  return "none";
}

export function formatHrDate(value: Date): string {
  return new Intl.DateTimeFormat("hr-HR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(value);
}

export function sanitaryLabel(expiresOn: Date | null, now: Date): { tone: "missing" | "ok" | "soon" | "expired"; text: string } {
  const days = daysUntilExpiry(expiresOn, now);
  if (days === null || !expiresOn) return { tone: "missing", text: "Nije unesena" };
  const date = formatHrDate(expiresOn);
  if (days < 0) return { tone: "expired", text: `Istekla · ${date}` };
  if (days <= EXPIRY_WARNING_DAYS) return { tone: "soon", text: `Sanitarna: vrijedi do ${date} · Istječe za ${days} dana` };
  return { tone: "ok", text: `Sanitarna: vrijedi do ${date}` };
}

export function combineDateAndTime(isoDate: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [hour, minute] = time.split(":").map(Number);
  if (hour > 23 || minute > 59) return null;
  const utc = new Date(`${isoDate}T${time}:00Z`);
  const zagrebWall = new Date(utc.toLocaleString("en-US", { timeZone: "Europe/Zagreb" }));
  return new Date(utc.getTime() + (utc.getTime() - zagrebWall.getTime()));
}

export function zagrebDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Zagreb",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function zagrebTime(date: Date): string {
  return new Intl.DateTimeFormat("hr-HR", {
    timeZone: "Europe/Zagreb",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}
