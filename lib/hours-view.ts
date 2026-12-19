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

const WEEKDAYS = ["Pon", "Uto", "Sri", "Čet", "Pet", "Sub", "Ned"] as const;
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
const EPOCH_MONDAY = "2024-01-01";
const MAX_INCLUSIVE_DAYS = 93;

export type HoursView = "biweekly" | "month";
export type ShiftBadge = "GO" | "BO" | "SD" | "SL" | "NP";

export type AttendanceDay = {
  date: string;
  day: number;
  weekday: (typeof WEEKDAYS)[number];
  weekend: boolean;
  holiday: string | null;
  holidayShort: string | null;
  today: boolean;
};

export type AttendanceEmployee = {
  id: string;
  fullName: string;
  jobTitle: string | null;
  locationName: string | null;
  role: "OWNER" | "ADMIN" | "MANAGER" | "EMPLOYEE";
};

export type AttendanceLog = {
  id: string;
  userId: string;
  employeeName: string;
  locationId: string;
  locationName: string;
  date: string;
  startTime: string;
  endTime: string | null;
  minutes: number;
  hours: number;
  note: string | null;
  kind: "CLOCK" | "OVERTIME";
  open: boolean;
  breakMinutes: 0;
  shiftCode: null;
};

export type AttendanceMark = {
  userId: string;
  date: string;
  code: ShiftBadge;
};

export function parseISODate(value: string): { y: number; m: number; d: number } | null {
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
  return { from: `${parsed.y}-${month}-01`, to: `${parsed.y}-${month}-${String(last).padStart(2, "0")}` };
}

export function viewRange(view: HoursView, anchor: string): { from: string; to: string } {
  return view === "month" ? monthRange(anchor) : biweekRange(anchor);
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
  if (!isSupportedDate(from) || !isSupportedDate(to)) return { ok: false, error: "Datum nije ispravan. Koristite oblik YYYY-MM-DD." };
  if (from > to) return { ok: false, error: "Datum od je nakon datuma do." };
  if (daysBetween(from, to) + 1 > MAX_INCLUSIVE_DAYS) return { ok: false, error: "Raspon može imati najviše 93 dana." };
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
  if (start.y === end.y && start.m === end.m) return `${start.d}.–${end.d}. ${MONTHS_GENITIVE[start.m - 1]} ${start.y}.`;
  return `${formatLong(from)} – ${formatLong(to)}`;
}

export function formatHours(hours: number): string {
  const rounded = Math.round(hours * 100) / 100;
  const [whole, fraction] = Math.abs(rounded).toFixed(2).split(".");
  const digits = fraction === "00" ? whole : `${whole},${fraction?.replace(/0$/, "")}`;
  return `${digits ?? "0"}h`;
}

export function formatSpan(start: string | null, end: string | null): string {
  if (!start) return "";
  const left = start.endsWith(":00") ? start.slice(0, 2) : start;
  if (!end) return `${left}–`;
  const right = end.endsWith(":00") ? end.slice(0, 2) : end;
  return `${left}–${right}`;
}
