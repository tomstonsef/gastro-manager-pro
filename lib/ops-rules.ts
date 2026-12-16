export const DOCUMENT_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
export const EXPIRY_WARNING_DAYS = 30;

export const SHIFT_LABELS = {
  WORK: "Radna smjena",
  DAY_OFF: "Slobodan dan",
  ANNUAL_LEAVE: "Godišnji odmor",
  SICK: "Bolovanje",
} as const;

export const DOCUMENT_LABELS = {
  EMPLOYMENT_CONTRACT: "Ugovor o radu",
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
  SUPPLIER_CONTRACT: "Ugovor s dobavljačem",
  OTHER: "Ostalo",
} as const;

export function isAllowedDocument(mime: string, size: number): boolean {
  return DOCUMENT_MIME.has(mime) && size > 0 && size <= MAX_DOCUMENT_BYTES;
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

export function expiryState(expiresOn: Date | null, now: Date, warningDays = EXPIRY_WARNING_DAYS): "none" | "soon" | "expired" {
  if (!expiresOn) return "none";
  const end = Date.UTC(expiresOn.getUTCFullYear(), expiresOn.getUTCMonth(), expiresOn.getUTCDate());
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const diff = Math.round((end - today) / 86400000);
  if (diff < 0) return "expired";
  if (diff <= warningDays) return "soon";
  return "none";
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
