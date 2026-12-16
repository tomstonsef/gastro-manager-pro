export const SHIFT_CODES = ["R", "GO", "BO", "SD", "BL"] as const;
export const WORK_LOG_STATUSES = ["DRAFT", "SUBMITTED", "APPROVED"] as const;

export type ShiftCode = (typeof SHIFT_CODES)[number];
export type WorkLogStatus = (typeof WORK_LOG_STATUSES)[number];
export type HoursView = "biweekly" | "month";

export const SHIFT_LABELS: Record<ShiftCode, string> = {
  R: "Redovni rad",
  GO: "Godišnji odmor",
  BO: "Bolovanje",
  SD: "Slobodan dan",
  BL: "Blagdan",
};

export const SHIFT_SHORT: Record<ShiftCode, string> = {
  R: "Redovni",
  GO: "Godišnji",
  BO: "Bolovanje",
  SD: "Slobodan",
  BL: "Blagdan",
};

export const STATUS_LABELS: Record<WorkLogStatus, string> = {
  DRAFT: "Skica",
  SUBMITTED: "Predano",
  APPROVED: "Odobreno",
};

const WEEKDAYS = ["Pon", "Uto", "Sri", "Čet", "Pet", "Sub", "Ned"] as const;
const MONTHS = [
  "siječanj",
  "veljača",
  "ožujak",
  "travanj",
  "svibanj",
  "lipanj",
  "srpanj",
  "kolovoz",
  "rujan",
  "listopad",
  "studeni",
  "prosinac",
] as const;
const MONTHS_GENITIVE = [
  "siječnja",
  "veljače",
  "ožujka",
  "travnja",
  "svibnja",
  "lipnja",
  "srpnja",
  "kolovoza",
  "rujna",
  "listopada",
  "studenoga",
  "prosinca",
] as const;

/** Monday that anchors the 14-day blocks. 1 January 2024 was a Monday. */
const EPOCH_MONDAY = "2024-01-01";
const MAX_INCLUSIVE_DAYS = 93;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

export const HR_HOLIDAYS_2026: Record<string, { name: string; short: string }> = {
  "2026-01-01": { name: "Nova godina", short: "Nova godina" },
  "2026-01-06": { name: "Sveta tri kralja", short: "Tri kralja" },
  "2026-04-05": { name: "Uskrs", short: "Uskrs" },
  "2026-04-06": { name: "Uskrsni ponedjeljak", short: "Uskrsni pon." },
  "2026-05-01": { name: "Praznik rada", short: "Praznik rada" },
  "2026-05-30": { name: "Dan državnosti", short: "Dan državnosti" },
  "2026-06-04": { name: "Tijelovo", short: "Tijelovo" },
  "2026-06-22": { name: "Dan antifašističke borbe", short: "Antifašistička" },
  "2026-08-05": { name: "Dan pobjede i domovinske zahvalnosti", short: "Dan pobjede" },
  "2026-08-15": { name: "Velika Gospa", short: "Velika Gospa" },
  "2026-11-01": { name: "Svi sveti", short: "Svi sveti" },
  "2026-11-18": { name: "Dan sjećanja", short: "Dan sjećanja" },
  "2026-12-25": { name: "Božić", short: "Božić" },
  "2026-12-26": { name: "Sveti Stjepan", short: "Sveti Stjepan" },
};

export type AttendanceDay = {
  date: string;
  day: number;
  weekday: (typeof WEEKDAYS)[number];
  weekend: boolean;
  holiday: string | null;
  holidayShort: string | null;
  today: boolean;
};

export type HoursLogDto = {
  id: string;
  userId: string;
  employeeName: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  breakMinutes: number;
  hours: number;
  note: string | null;
  shiftCode: ShiftCode | null;
  status: WorkLogStatus;
  locationId: string | null;
};

export type HoursEmployeeDto = {
  id: string;
  fullName: string;
  jobTitle: string | null;
  locationName: string | null;
  role: "OWNER" | "ADMIN" | "MANAGER" | "EMPLOYEE";
};

export type HoursRangeResponse = {
  companyId: string;
  from: string;
  to: string;
  employees: HoursEmployeeDto[];
  logs: HoursLogDto[];
};

export type ParsedWorkLog = {
  startTime: string | null;
  endTime: string | null;
  breakMinutes: number;
  note: string | null;
  shiftCode: ShiftCode | null;
  status?: WorkLogStatus;
  hours: number;
};

type DateParts = { y: number; m: number; d: number };

export function parseISODate(value: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return { y, m, d };
}

export function isSupportedDate(value: string): boolean {
  return Boolean(parseISODate(value)) && value >= "2000-01-01" && value <= "2100-12-31";
}

export function isoToUtcDate(value: string): Date {
  const parsed = parseISODate(value);
  if (!parsed) throw new Error("Datum nije ispravan.");
  return new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d));
}

export function addDays(value: string, days: number): string {
  const parsed = parseISODate(value);
  if (!parsed) throw new Error("Datum nije ispravan.");
  return new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d + days)).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  const start = parseISODate(from);
  const end = parseISODate(to);
  if (!start || !end) throw new Error("Datum nije ispravan.");
  return Math.round((Date.UTC(end.y, end.m - 1, end.d) - Date.UTC(start.y, start.m - 1, start.d)) / 86_400_000);
}

export function weekdayMonday(value: string): number {
  const parsed = parseISODate(value);
  if (!parsed) throw new Error("Datum nije ispravan.");
  return (new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d)).getUTCDay() + 6) % 7;
}

export function zagrebToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Zagreb",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) throw new Error("Datum nije dostupan.");
  return `${year}-${month}-${day}`;
}

export function biweekRange(anchor: string): { from: string; to: string } {
  if (!parseISODate(anchor)) throw new Error("Datum nije ispravan.");
  const monday = addDays(anchor, -weekdayMonday(anchor));
  const weekIndex = Math.floor(daysBetween(EPOCH_MONDAY, monday) / 7);
  const from = weekIndex % 2 === 0 ? monday : addDays(monday, -7);
  return { from, to: addDays(from, 13) };
}

export function monthRange(anchor: string): { from: string; to: string } {
  const parsed = parseISODate(anchor);
  if (!parsed) throw new Error("Datum nije ispravan.");
  const month = String(parsed.m).padStart(2, "0");
  const last = new Date(Date.UTC(parsed.y, parsed.m, 0)).getUTCDate();
  return {
    from: `${parsed.y}-${month}-01`,
    to: `${parsed.y}-${month}-${String(last).padStart(2, "0")}`,
  };
}

export function describeDay(value: string, today: string): AttendanceDay {
  const parsed = parseISODate(value);
  if (!parsed) throw new Error("Datum nije ispravan.");
  const index = weekdayMonday(value);
  const holiday = HR_HOLIDAYS_2026[value];
  return {
    date: value,
    day: parsed.d,
    weekday: WEEKDAYS[index] ?? "Pon",
    weekend: index >= 5,
    holiday: holiday?.name ?? null,
    holidayShort: holiday?.short ?? null,
    today: value === today,
  };
}

export function enumerateDays(from: string, to: string, today: string): AttendanceDay[] {
  const span = daysBetween(from, to);
  if (span < 0 || span > MAX_INCLUSIVE_DAYS - 1) throw new Error("Raspon datuma nije podržan.");
  const days: AttendanceDay[] = [];
  for (let offset = 0; offset <= span; offset += 1) days.push(describeDay(addDays(from, offset), today));
  return days;
}

export function viewRange(view: HoursView, anchor: string): { from: string; to: string } {
  return view === "month" ? monthRange(anchor) : biweekRange(anchor);
}

export function parseApiRange(
  from: string | null,
  to: string | null,
  today: string,
): { ok: true; from: string; to: string } | { ok: false; error: string } {
  if (!from && !to) {
    const range = biweekRange(today);
    return { ok: true, from: range.from, to: range.to };
  }
  if (!from || !to) return { ok: false, error: "Parametri from i to moraju ići zajedno, u obliku YYYY-MM-DD." };
  if (!isSupportedDate(from) || !isSupportedDate(to)) {
    return { ok: false, error: "Datum nije ispravan. Koristite oblik YYYY-MM-DD." };
  }
  if (from > to) return { ok: false, error: "Datum od je nakon datuma do." };
  if (daysBetween(from, to) + 1 > MAX_INCLUSIVE_DAYS) {
    return { ok: false, error: "Raspon može imati najviše 93 dana." };
  }
  return { ok: true, from, to };
}

export function formatLong(value: string): string {
  const parsed = parseISODate(value);
  if (!parsed) return value;
  return `${parsed.d}. ${MONTHS_GENITIVE[parsed.m - 1]} ${parsed.y}.`;
}

export function formatMonthTitle(value: string): string {
  const parsed = parseISODate(value);
  if (!parsed) return value;
  const month = MONTHS[parsed.m - 1] ?? "";
  return `${month.charAt(0).toLocaleUpperCase("hr-HR")}${month.slice(1)} ${parsed.y}.`;
}

export function formatRangeLabel(from: string, to: string): string {
  const start = parseISODate(from);
  const end = parseISODate(to);
  if (!start || !end) return `${from} – ${to}`;
  if (start.y === end.y && start.m === end.m) {
    return `${start.d}.–${end.d}. ${MONTHS_GENITIVE[start.m - 1]} ${start.y}.`;
  }
  return `${formatLong(from)} – ${formatLong(to)}`;
}

export function formatHours(hours: number): string {
  const rounded = Math.round(hours * 100) / 100;
  const negative = rounded < 0;
  const [whole, fraction] = Math.abs(rounded).toFixed(2).split(".");
  const digits = fraction === "00" ? whole : `${whole},${fraction?.replace(/0$/, "")}`;
  return `${negative ? "−" : ""}${digits ?? "0"}h`;
}

export function formatSpan(start: string | null, end: string | null): string {
  if (!start || !end) return "";
  return `${shortTime(start)}–${shortTime(end)}`;
}

function shortTime(value: string): string {
  return value.endsWith(":00") ? value.slice(0, 2) : value;
}

export function canEditEntry(
  actor: { id: string; canManage: boolean },
  targetUserId: string,
  status: WorkLogStatus | null,
): boolean {
  if (actor.canManage) return true;
  return actor.id === targetUserId && status !== "APPROVED";
}

export function canOpenCell(actor: { id: string; canManage: boolean }, targetUserId: string): boolean {
  return actor.canManage || actor.id === targetUserId;
}

export function computeWorkHours(input: {
  startTime: string | null;
  endTime: string | null;
  breakMinutes: number;
  shiftCode: ShiftCode | null;
}): { ok: true; hours: number } | { ok: false; error: string } {
  const absence = input.shiftCode !== null && input.shiftCode !== "R";
  const hasStart = Boolean(input.startTime);
  const hasEnd = Boolean(input.endTime);
  if (hasStart !== hasEnd) return { ok: false, error: "Unesite i početak i kraj smjene." };
  if (!hasStart || !hasEnd || !input.startTime || !input.endTime) {
    if (absence) return { ok: true, hours: 0 };
    return { ok: false, error: "Unesite početak i kraj smjene." };
  }
  const start = toMinutes(input.startTime);
  const end = toMinutes(input.endTime);
  if (start === end) return { ok: false, error: "Kraj smjene mora biti nakon početka." };
  const span = end > start ? end - start : end + 24 * 60 - start;
  if (input.breakMinutes >= span) return { ok: false, error: "Pauza je duža od trajanja smjene." };
  return { ok: true, hours: Math.round(((span - input.breakMinutes) / 60) * 100) / 100 };
}

function toMinutes(value: string): number {
  const [hours, minutes] = value.split(":");
  return Number(hours) * 60 + Number(minutes);
}

export function parseWorkLogFields(input: {
  startTime?: string | null;
  endTime?: string | null;
  breakMinutes?: number;
  note?: string | null;
  shiftCode?: string | null;
  status?: string;
}): { ok: true; value: ParsedWorkLog } | { ok: false; error: string } {
  const startTime = cleanTime(input.startTime);
  const endTime = cleanTime(input.endTime);
  if (startTime === "invalid" || endTime === "invalid") return { ok: false, error: "Vrijeme mora biti u obliku HH:mm." };
  const breakMinutes = input.breakMinutes ?? 0;
  if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > 720) {
    return { ok: false, error: "Pauza mora biti između 0 i 720 minuta." };
  }
  const note = (input.note ?? "").trim();
  if (note.length > 500) return { ok: false, error: "Bilješka može imati najviše 500 znakova." };
  const shiftCode = cleanShift(input.shiftCode);
  if (shiftCode === "invalid") return { ok: false, error: "Oznaka smjene nije prepoznata." };
  if (input.status !== undefined && !isStatus(input.status)) return { ok: false, error: "Status evidencije nije prepoznat." };
  const computed = computeWorkHours({ startTime, endTime, breakMinutes, shiftCode });
  if (!computed.ok) return computed;
  return {
    ok: true,
    value: {
      startTime,
      endTime,
      breakMinutes,
      note: note || null,
      shiftCode,
      ...(input.status && isStatus(input.status) ? { status: input.status } : {}),
      hours: computed.hours,
    },
  };
}

function cleanTime(value: string | null | undefined): string | null | "invalid" {
  if (value == null || value.trim() === "") return null;
  const trimmed = value.trim().slice(0, 5);
  return CLOCK.test(trimmed) ? trimmed : "invalid";
}

function cleanShift(value: string | null | undefined): ShiftCode | null | "invalid" {
  if (value == null || value.trim() === "") return null;
  const code = value.trim().toUpperCase();
  return SHIFT_CODES.includes(code as ShiftCode) ? (code as ShiftCode) : "invalid";
}

function isStatus(value: string): value is WorkLogStatus {
  return WORK_LOG_STATUSES.includes(value as WorkLogStatus);
}

export function roundHours(hours: number): number {
  return Math.round(hours * 100) / 100;
}
