import assert from "node:assert/strict";
import test from "node:test";
import {
  HR_HOLIDAYS_2026,
  biweekRange,
  canEditEntry,
  canOpenCell,
  computeWorkHours,
  daysBetween,
  describeDay,
  enumerateDays,
  formatHours,
  formatLong,
  formatMonthTitle,
  formatRangeLabel,
  formatSpan,
  monthRange,
  parseApiRange,
  parseISODate,
  parseWorkLogFields,
  weekdayMonday,
  zagrebToday,
} from "../lib/hours-calendar.ts";
import { canEditWorkLog, canManageWorkHours } from "../lib/permissions.ts";

const HOLIDAYS = [
  "2026-01-01",
  "2026-01-06",
  "2026-04-05",
  "2026-04-06",
  "2026-05-01",
  "2026-05-30",
  "2026-06-04",
  "2026-06-22",
  "2026-08-05",
  "2026-08-15",
  "2026-11-01",
  "2026-11-18",
  "2026-12-25",
  "2026-12-26",
];

test("Croatian 2026 public holidays are exactly the official list", () => {
  assert.deepEqual(Object.keys(HR_HOLIDAYS_2026), HOLIDAYS);
  assert.equal(describeDay("2026-01-01", "2026-01-02").holiday, "Nova godina");
  assert.equal(describeDay("2026-01-01", "2026-01-02").weekday, "Čet");
  assert.equal(describeDay("2026-01-01", "2026-01-02").weekend, false);
  assert.equal(describeDay("2026-12-19", "2026-12-19").holiday, null);
});

test("biweekly blocks are Monday to Sunday and stay stable across the epoch", () => {
  assert.equal(weekdayMonday("2024-01-01"), 0);
  assert.equal(weekdayMonday("2024-01-07"), 6);
  assert.deepEqual(biweekRange("2024-01-01"), { from: "2024-01-01", to: "2024-01-14" });
  assert.deepEqual(biweekRange("2024-01-14"), { from: "2024-01-01", to: "2024-01-14" });
  assert.deepEqual(biweekRange("2024-01-15"), { from: "2024-01-15", to: "2024-01-28" });
  assert.deepEqual(biweekRange("2023-12-31"), { from: "2023-12-18", to: "2023-12-31" });
  const block = biweekRange("2026-12-16");
  assert.equal(daysBetween(block.from, block.to), 13);
  assert.equal(weekdayMonday(block.from), 0);
  assert.equal(weekdayMonday(block.to), 6);
  assert.equal(enumerateDays(block.from, block.to, "2026-12-16").length, 14);
  assert.equal(describeDay("2024-01-06", "2026-01-01").weekend, true);
  assert.equal(describeDay("2024-01-05", "2026-01-01").weekend, false);
});

test("month ranges include every day, including February", () => {
  assert.deepEqual(monthRange("2026-02-16"), { from: "2026-02-01", to: "2026-02-28" });
  assert.deepEqual(monthRange("2028-02-16"), { from: "2028-02-01", to: "2028-02-29" });
  assert.deepEqual(monthRange("2026-12-16"), { from: "2026-12-01", to: "2026-12-31" });
  assert.equal(enumerateDays("2026-12-01", "2026-12-31", "2026-12-16").length, 31);
  assert.equal(parseISODate("2026-02-31"), null);
});

test("API date filters accept a day or a month and reject a broken range", () => {
  const open = parseApiRange(null, null, "2026-12-16");
  assert.equal(open.ok, true);
  if (open.ok) assert.equal(daysBetween(open.from, open.to), 13);
  assert.deepEqual(parseApiRange("2026-12-16", "2026-12-16", "2026-12-16"), {
    ok: true,
    from: "2026-12-16",
    to: "2026-12-16",
  });
  assert.equal(parseApiRange("2026-01-01", "2026-04-03", "2026-01-01").ok, true);
  assert.equal(parseApiRange("2026-01-01", "2026-04-04", "2026-01-01").ok, false);
  assert.equal(parseApiRange("2026-12-31", "2026-12-01", "2026-12-01").ok, false);
  assert.equal(parseApiRange("2026-12-01", null, "2026-12-01").ok, false);
  assert.equal(parseApiRange("16.12.2026", "2026-12-16", "2026-12-16").ok, false);
});

test("worked hours subtract the break and keep overnight shifts", () => {
  assert.deepEqual(computeWorkHours({ startTime: "08:00", endTime: "16:00", breakMinutes: 30, shiftCode: "R" }), {
    ok: true,
    hours: 7.5,
  });
  assert.deepEqual(computeWorkHours({ startTime: "22:00", endTime: "06:00", breakMinutes: 0, shiftCode: null }), {
    ok: true,
    hours: 8,
  });
  assert.deepEqual(computeWorkHours({ startTime: "23:00", endTime: "01:30", breakMinutes: 0, shiftCode: null }), {
    ok: true,
    hours: 2.5,
  });
  assert.equal(computeWorkHours({ startTime: "08:00", endTime: "08:00", breakMinutes: 0, shiftCode: null }).ok, false);
  assert.equal(computeWorkHours({ startTime: "08:00", endTime: "08:20", breakMinutes: 30, shiftCode: null }).ok, false);
  assert.deepEqual(computeWorkHours({ startTime: null, endTime: null, breakMinutes: 0, shiftCode: "GO" }), {
    ok: true,
    hours: 0,
  });
  assert.deepEqual(computeWorkHours({ startTime: "08:00", endTime: "12:00", breakMinutes: 0, shiftCode: "BO" }), {
    ok: true,
    hours: 4,
  });
  assert.equal(computeWorkHours({ startTime: null, endTime: null, breakMinutes: 0, shiftCode: null }).ok, false);
  const parsed = parseWorkLogFields({ startTime: "08:00", endTime: "16:00", breakMinutes: 30, note: "  šank  ", shiftCode: "r" });
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.value.hours, 7.5);
    assert.equal(parsed.value.shiftCode, "R");
    assert.equal(parsed.value.note, "šank");
  }
  assert.equal(parseWorkLogFields({ shiftCode: "GO" }).ok, true);
  assert.equal(parseWorkLogFields({ startTime: "25:00", endTime: "16:00" }).ok, false);
  assert.equal(formatSpan("08:00", "16:00"), "08–16");
  assert.equal(formatSpan("08:30", "16:15"), "08:30–16:15");
  assert.equal(formatHours(8), "8h");
  assert.equal(formatHours(7.5), "7,5h");
  assert.equal(formatHours(8.33), "8,33h");
  assert.equal(formatLong("2026-12-14"), "14. prosinca 2026.");
  assert.equal(formatRangeLabel("2026-12-01", "2026-12-14"), "1.–14. prosinca 2026.");
  assert.equal(formatMonthTitle("2026-12-01"), "Prosinac 2026.");
});

test("Zagreb calendar date crosses midnight in local time", () => {
  assert.equal(zagrebToday(new Date("2026-06-21T22:30:00.000Z")), "2026-06-22");
  assert.equal(zagrebToday(new Date("2026-01-15T22:30:00.000Z")), "2026-01-15");
  assert.equal(zagrebToday(new Date("2026-01-15T23:30:00.000Z")), "2026-01-16");
});

test("owners, admins and managers can edit any entry; employees only their own open ones", () => {
  assert.equal(canManageWorkHours("OWNER"), true);
  assert.equal(canManageWorkHours("ADMIN"), true);
  assert.equal(canManageWorkHours("MANAGER"), true);
  assert.equal(canManageWorkHours("EMPLOYEE"), false);
  assert.equal(canEditWorkLog({ id: "owner", role: "OWNER" }, { userId: "ana", status: "APPROVED" }), true);
  assert.equal(canEditWorkLog({ id: "admin", role: "ADMIN" }, { userId: "ana", status: "APPROVED" }), true);
  assert.equal(canEditWorkLog({ id: "lead", role: "MANAGER" }, { userId: "ana", status: "DRAFT" }), true);
  assert.equal(canEditWorkLog({ id: "ana", role: "EMPLOYEE" }, { userId: "ana", status: "DRAFT" }), true);
  assert.equal(canEditWorkLog({ id: "ana", role: "EMPLOYEE" }, { userId: "ana", status: "SUBMITTED" }), true);
  assert.equal(canEditWorkLog({ id: "ana", role: "EMPLOYEE" }, { userId: "ana", status: "APPROVED" }), false);
  assert.equal(canEditWorkLog({ id: "ana", role: "EMPLOYEE" }, { userId: "ivo", status: "DRAFT" }), false);
  assert.equal(canEditEntry({ id: "ana", canManage: false }, "ana", null), true);
  assert.equal(canOpenCell({ id: "ana", canManage: false }, "ivo"), false);
  assert.equal(canOpenCell({ id: "lead", canManage: true }, "ivo"), true);
});

test("impossible calendar dates are rejected", () => {
  assert.equal(parseISODate("2026-02-31"), null);
  assert.equal(parseISODate("2026-13-01"), null);
});
