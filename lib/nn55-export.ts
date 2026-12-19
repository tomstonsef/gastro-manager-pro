import { addIsoDays } from "@/lib/ops-rules";
import { croatianHolidays, enumerateIsoDays, isCroatianHoliday, weekdayMonday } from "@/lib/leave-rules";
import { buildXlsx, type XlsxCell } from "@/lib/xlsx";

export type Nn55DayMark = "GO" | "BO" | "SL" | "NP" | "SD" | "";

export type Nn55TimeSlice = {
  date: string;
  startTime: string;
  endTime: string | null;
  minutes: number;
  kind: "CLOCK" | "OVERTIME";
  note: string | null;
};

export type Nn55EmployeeSheet = {
  companyName: string;
  locationName: string;
  employeeName: string;
  jobTitle: string | null;
  year: number;
  month: number;
  days: Array<{
    date: string;
    weekday: string;
    holiday: string | null;
    startTime: string | null;
    endTime: string | null;
    regularHours: number;
    overtimeHours: number;
    nightHours: number;
    sundayHolidayHours: number;
    mark: Nn55DayMark;
    note: string | null;
  }>;
};

const WEEKDAYS = ["ponedjeljak", "utorak", "srijeda", "četvrtak", "petak", "subota", "nedjelja"] as const;

export function attendanceEmployeesForNn55<T extends { role: string }>(employees: T[]): T[] {
  return employees.filter((employee) => employee.role !== "OWNER");
}

export function nightMinutes(startTime: string, endTime: string | null): number {
  if (!endTime) return 0;
  const start = minutesOf(startTime);
  let end = minutesOf(endTime);
  if (start === null || end === null) return 0;
  if (end <= start) end += 24 * 60;
  let night = 0;
  for (let minute = start; minute < end; minute += 1) {
    const clock = minute % (24 * 60);
    if (clock >= 22 * 60 || clock < 6 * 60) night += 1;
  }
  return night;
}

export function sundayOrHolidayHours(date: string, minutes: number): number {
  if (minutes <= 0) return 0;
  if (weekdayMonday(date) === 6 || isCroatianHoliday(date)) return roundHours(minutes);
  return 0;
}

export function buildNn55Sheet(input: {
  companyName: string;
  locationName: string;
  employeeName: string;
  jobTitle: string | null;
  year: number;
  month: number;
  logs: Nn55TimeSlice[];
  marks: Array<{ date: string; code: Nn55DayMark }>;
}): Nn55EmployeeSheet {
  const from = `${input.year}-${String(input.month).padStart(2, "0")}-01`;
  const last = new Date(Date.UTC(input.year, input.month, 0)).getUTCDate();
  const to = `${input.year}-${String(input.month).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
  const holidays = croatianHolidays(input.year);
  const logsByDate = new Map<string, Nn55TimeSlice[]>();
  for (const log of input.logs) {
    const row = logsByDate.get(log.date) ?? [];
    row.push(log);
    logsByDate.set(log.date, row);
  }
  const markByDate = new Map(input.marks.map((mark) => [mark.date, mark.code === "SD" ? "SL" : mark.code]));
  const days = enumerateIsoDays(from, to).map((date) => {
    const logs = logsByDate.get(date) ?? [];
    const clock = logs.filter((log) => log.kind === "CLOCK");
    const overtime = logs.filter((log) => log.kind === "OVERTIME");
    const regularMinutes = clock.reduce((sum, log) => sum + log.minutes, 0);
    const overtimeMinutes = overtime.reduce((sum, log) => sum + log.minutes, 0);
    const night = logs.reduce((sum, log) => sum + nightMinutes(log.startTime, log.endTime), 0);
    const first = logs[0];
    const lastLog = logs[logs.length - 1];
    return {
      date,
      weekday: WEEKDAYS[weekdayMonday(date)] ?? "ponedjeljak",
      holiday: holidays[date] ?? null,
      startTime: first?.startTime ?? null,
      endTime: lastLog?.endTime ?? null,
      regularHours: roundHours(regularMinutes),
      overtimeHours: roundHours(overtimeMinutes),
      nightHours: roundHours(night),
      sundayHolidayHours: sundayOrHolidayHours(date, regularMinutes + overtimeMinutes),
      mark: (markByDate.get(date) ?? "") as Nn55DayMark,
      note: logs.map((log) => log.note).filter(Boolean).join("; ") || null,
    };
  });
  return { ...input, days };
}

export function nn55Workbook(sheet: Nn55EmployeeSheet): Buffer {
  const monthLabel = `${String(sheet.month).padStart(2, "0")}.${sheet.year}.`;
  const rows: XlsxCell[][] = [
    ["Evidencija o radnicima i radnom vremenu"],
    ["Pravilnik NN 55/2024"],
    ["Poslodavac", sheet.companyName],
    ["Lokacija", sheet.locationName],
    ["Radnik", sheet.employeeName],
    ["Radno mjesto", sheet.jobTitle ?? ""],
    ["Razdoblje", monthLabel],
    [],
    ["Datum", "Dan", "Blagdan", "Početak", "Završetak", "Redovni sati", "Prekovremeni", "Noćni", "Nedjelja/blagdan", "Oznaka", "Napomena"],
  ];
  let regular = 0;
  let overtime = 0;
  let night = 0;
  let sunday = 0;
  let go = 0;
  let bo = 0;
  let sl = 0;
  let np = 0;
  for (const day of sheet.days) {
    regular += day.regularHours;
    overtime += day.overtimeHours;
    night += day.nightHours;
    sunday += day.sundayHolidayHours;
    if (day.mark === "GO") go += 1;
    if (day.mark === "BO") bo += 1;
    if (day.mark === "SL") sl += 1;
    if (day.mark === "NP") np += 1;
    rows.push([
      day.date,
      day.weekday,
      day.holiday ?? "",
      day.startTime ?? "",
      day.endTime ?? "",
      day.regularHours,
      day.overtimeHours,
      day.nightHours,
      day.sundayHolidayHours,
      day.mark,
      day.note ?? "",
    ]);
  }
  rows.push([]);
  rows.push(["Ukupno redovni sati", Math.round(regular * 100) / 100]);
  rows.push(["Ukupno prekovremeni", Math.round(overtime * 100) / 100]);
  rows.push(["Ukupno noćni", Math.round(night * 100) / 100]);
  rows.push(["Ukupno nedjelja/blagdan", Math.round(sunday * 100) / 100]);
  rows.push(["Dani GO", go]);
  rows.push(["Dani BO", bo]);
  rows.push(["Dani SL", sl]);
  rows.push(["Dani NP", np]);
  return buildXlsx([{ name: "Evidencija", rows }]);
}

export function nn55FileName(employeeName: string, year: number, month: number): string {
  const safe = employeeName.replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, " ").trim() || "Radnik";
  return `${safe}_Evidencija_rada_${year}-${String(month).padStart(2, "0")}.xlsx`;
}

export function monthDateBounds(year: number, month: number): { from: string; to: string; next: string } {
  const from = `${year}-${String(month).padStart(2, "0")}-01`;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const next = `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`;
  return { from, to: addIsoDays(next, -1), next };
}

function minutesOf(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function roundHours(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}
