import { addIsoDays } from "@/lib/ops-rules";

export const LEAVE_TYPES = ["GO", "SL", "BO", "NP"] as const;
export type LeaveTypeName = (typeof LEAVE_TYPES)[number];

export const LEAVE_STATUSES = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const;
export type LeaveStatusName = (typeof LEAVE_STATUSES)[number];

export const LEAVE_TYPE_LABELS: Record<LeaveTypeName, string> = {
  GO: "Godišnji odmor",
  SL: "Slobodan dan / plaćeni dopust",
  BO: "Bolovanje",
  NP: "Neplaćeni dopust",
};

export const LEAVE_STATUS_LABELS: Record<LeaveStatusName, string> = {
  PENDING: "Na čekanju",
  APPROVED: "Odobreno",
  REJECTED: "Odbijeno",
  CANCELLED: "Otkazano",
};

export const DEFAULT_ANNUAL_LEAVE_DAYS = 20;
export const MAX_LEAVE_SPAN_DAYS = 366;
export const LEAVE_NOTE_MAX = 500;
export const LEAVE_FILE_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
export const LEAVE_FILE_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";
export const LEAVE_FILE_TYPE_ERROR = "Dozvoljeni su PDF, JPG, PNG i WEBP do 4 MB.";
export const MAX_LEAVE_FILE_BYTES = 4 * 1024 * 1024;

export type LeaveRange = { startDate: string; endDate: string };

export type LeaveBalanceView = {
  year: number;
  entitlementDays: number;
  carryoverDays: number;
  totalDays: number;
  usedDays: number;
  pendingDays: number;
  remainingDays: number;
};

export type LeaveOverlapInput = {
  id: string;
  userId: string;
  fullName: string;
  role: string;
  jobTitle: string | null;
  type: LeaveTypeName;
  startDate: string;
  endDate: string;
  status: LeaveStatusName;
};

export type LeaveOverlapWarning = {
  date: string;
  group: string;
  people: string[];
};

export function isLeaveType(value: string): value is LeaveTypeName {
  return (LEAVE_TYPES as readonly string[]).includes(value);
}

export function isLeaveStatus(value: string): value is LeaveStatusName {
  return (LEAVE_STATUSES as readonly string[]).includes(value);
}

export function parseIsoDate(value: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return { y, m, d };
}

export function isSupportedLeaveDate(value: string): boolean {
  return Boolean(parseIsoDate(value)) && value >= "2000-01-01" && value <= "2100-12-31";
}

export function weekdayMonday(value: string): number {
  const parsed = parseIsoDate(value);
  if (!parsed) throw new Error("Datum nije ispravan.");
  return (new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d)).getUTCDay() + 6) % 7;
}

export function enumerateIsoDays(from: string, to: string): string[] {
  if (!parseIsoDate(from) || !parseIsoDate(to) || from > to) return [];
  const days: string[] = [];
  let cursor = from;
  while (cursor <= to && days.length <= MAX_LEAVE_SPAN_DAYS) {
    days.push(cursor);
    cursor = addIsoDays(cursor, 1);
  }
  return days;
}

export function calendarDaysInclusive(from: string, to: string): number {
  return enumerateIsoDays(from, to).length;
}

function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function croatianHolidays(year: number): Record<string, string> {
  const easter = easterSunday(year);
  return {
    [`${year}-01-01`]: "Nova godina",
    [`${year}-01-06`]: "Sveta tri kralja",
    [easter]: "Uskrs",
    [addIsoDays(easter, 1)]: "Uskrsni ponedjeljak",
    [`${year}-05-01`]: "Praznik rada",
    [`${year}-05-30`]: "Dan državnosti",
    [addIsoDays(easter, 60)]: "Tijelovo",
    [`${year}-06-22`]: "Dan antifašističke borbe",
    [`${year}-08-05`]: "Dan pobjede i domovinske zahvalnosti",
    [`${year}-08-15`]: "Velika Gospa",
    [`${year}-11-01`]: "Svi sveti",
    [`${year}-11-18`]: "Dan sjećanja",
    [`${year}-12-25`]: "Božić",
    [`${year}-12-26`]: "Sveti Stjepan",
  };
}

export function isCroatianHoliday(value: string): boolean {
  const parsed = parseIsoDate(value);
  if (!parsed) return false;
  return Boolean(croatianHolidays(parsed.y)[value]);
}

export function isWorkingDay(value: string): boolean {
  if (!parseIsoDate(value)) return false;
  return weekdayMonday(value) < 5 && !isCroatianHoliday(value);
}

export function workingDaysInRange(from: string, to: string): string[] {
  return enumerateIsoDays(from, to).filter(isWorkingDay);
}

export function countWorkingDays(from: string, to: string): number {
  return workingDaysInRange(from, to).length;
}

/** GO, SL and NP mark working days. BO follows the medical certificate and marks every calendar day. */
export function attendanceDaysForLeave(type: LeaveTypeName, from: string, to: string): string[] {
  if (type === "BO") return enumerateIsoDays(from, to);
  return workingDaysInRange(from, to);
}

export function rangesOverlap(a: LeaveRange, b: LeaveRange): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

export function leaveUsesAnnualBalance(type: LeaveTypeName): boolean {
  return type === "GO";
}

export function workingDaysInYear(from: string, to: string, year: number): number {
  const start = from < `${year}-01-01` ? `${year}-01-01` : from;
  const end = to > `${year}-12-31` ? `${year}-12-31` : to;
  if (start > end) return 0;
  return countWorkingDays(start, end);
}

export function computeLeaveBalance(input: {
  year: number;
  entitlementDays?: number | null;
  carryoverDays?: number | null;
  requests: Array<{ type: LeaveTypeName; status: LeaveStatusName; startDate: string; endDate: string }>;
}): LeaveBalanceView {
  const entitlementDays = Number.isInteger(input.entitlementDays) ? Number(input.entitlementDays) : DEFAULT_ANNUAL_LEAVE_DAYS;
  const carryoverDays = Number.isInteger(input.carryoverDays) ? Number(input.carryoverDays) : 0;
  const totalDays = entitlementDays + carryoverDays;
  let usedDays = 0;
  let pendingDays = 0;
  for (const request of input.requests) {
    if (!leaveUsesAnnualBalance(request.type)) continue;
    const days = workingDaysInYear(request.startDate, request.endDate, input.year);
    if (request.status === "APPROVED") usedDays += days;
    if (request.status === "PENDING") pendingDays += days;
  }
  return {
    year: input.year,
    entitlementDays,
    carryoverDays,
    totalDays,
    usedDays,
    pendingDays,
    remainingDays: totalDays - usedDays - pendingDays,
  };
}

export function overlapGroupKey(role: string, jobTitle: string | null): string {
  const title = jobTitle?.trim();
  return title ? `${role}:${title}` : role;
}

export function findLeaveOverlapWarnings(requests: LeaveOverlapInput[]): LeaveOverlapWarning[] {
  const active = requests.filter((row) => row.status === "PENDING" || row.status === "APPROVED");
  const byDate = new Map<string, Map<string, Set<string>>>();
  for (const request of active) {
    const group = overlapGroupKey(request.role, request.jobTitle);
    for (const date of enumerateIsoDays(request.startDate, request.endDate)) {
      const groups = byDate.get(date) ?? new Map<string, Set<string>>();
      const people = groups.get(group) ?? new Set<string>();
      people.add(request.fullName);
      groups.set(group, people);
      byDate.set(date, groups);
    }
  }
  const warnings: LeaveOverlapWarning[] = [];
  for (const [date, groups] of [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    for (const [group, people] of groups) {
      if (people.size < 2) continue;
      warnings.push({ date, group, people: [...people].sort((a, b) => a.localeCompare(b, "hr")) });
    }
  }
  return warnings;
}

export function shiftKindForLeave(type: LeaveTypeName): "ANNUAL_LEAVE" | "DAY_OFF" | "SICK" | "UNPAID_LEAVE" {
  if (type === "GO") return "ANNUAL_LEAVE";
  if (type === "BO") return "SICK";
  if (type === "NP") return "UNPAID_LEAVE";
  return "DAY_OFF";
}

export function attendanceCodeForLeave(type: LeaveTypeName): "GO" | "SL" | "BO" | "NP" {
  return type;
}

export function isAllowedLeaveFile(mime: string, size: number, fileName?: string): boolean {
  if (size <= 0 || size > MAX_LEAVE_FILE_BYTES) return false;
  if (LEAVE_FILE_MIME.has(mime)) return true;
  const loose = !mime || mime === "application/octet-stream";
  const name = fileName?.toLowerCase() ?? "";
  return loose && (name.endsWith(".pdf") || name.endsWith(".jpg") || name.endsWith(".jpeg") || name.endsWith(".png") || name.endsWith(".webp"));
}

export function resolvedLeaveMime(mime: string, fileName = ""): string {
  if (LEAVE_FILE_MIME.has(mime)) return mime;
  const name = fileName.toLowerCase();
  if (name.endsWith(".pdf")) return "application/pdf";
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".webp")) return "image/webp";
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  return mime || "application/octet-stream";
}

export function sanitizeLeaveFileName(raw: string): string {
  const base = raw.replaceAll("\\", "/").split("/").pop() ?? "";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^\.+/, "").slice(0, 80);
  return cleaned || "prilog";
}

export function clipNote(value: string | null | undefined, max = LEAVE_NOTE_MAX): string | null {
  const text = value?.trim() ?? "";
  if (!text) return null;
  return text.slice(0, max);
}

export function parseEntitlementDays(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").trim());
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 60) return null;
  return parsed;
}

export function monthRangeIso(year: number, month: number): { from: string; to: string } {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(last).padStart(2, "0")}` };
}

export function previousMonth(today: string): { year: number; month: number } {
  const parsed = parseIsoDate(today);
  if (!parsed) throw new Error("Datum nije ispravan.");
  if (parsed.m === 1) return { year: parsed.y - 1, month: 12 };
  return { year: parsed.y, month: parsed.m - 1 };
}
