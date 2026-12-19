import assert from "node:assert/strict";
import test from "node:test";
import {
  HR_HOLIDAYS_2026,
  biweekRange,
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
  weekdayMonday,
  zagrebToday,
} from "../lib/hours-view.ts";
import {
  attendanceLocationIds,
  attendanceOwnOnly,
  canMutateTimeEntry,
  employeeMayMutateWorkDate,
} from "../lib/hours-access.ts";
import { canDeleteTimeEntry } from "../lib/permissions.ts";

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
  assert.equal(describeDay("2026-12-19", "2026-12-19").holiday, null);
});

test("biweekly blocks are Monday to Sunday", () => {
  assert.equal(weekdayMonday("2024-01-01"), 0);
  assert.deepEqual(biweekRange("2024-01-01"), { from: "2024-01-01", to: "2024-01-14" });
  assert.deepEqual(biweekRange("2024-01-15"), { from: "2024-01-15", to: "2024-01-28" });
  assert.deepEqual(biweekRange("2023-12-31"), { from: "2023-12-18", to: "2023-12-31" });
  const block = biweekRange("2026-12-16");
  assert.equal(daysBetween(block.from, block.to), 13);
  assert.equal(weekdayMonday(block.from), 0);
  assert.equal(weekdayMonday(block.to), 6);
  assert.equal(enumerateDays(block.from, block.to, "2026-12-16").length, 14);
});

test("month ranges and the JSON date filter stay bounded", () => {
  assert.deepEqual(monthRange("2026-02-16"), { from: "2026-02-01", to: "2026-02-28" });
  assert.deepEqual(monthRange("2026-12-16"), { from: "2026-12-01", to: "2026-12-31" });
  assert.equal(parseISODate("2026-02-31"), null);
  assert.equal(parseApiRange("2026-12-16", "2026-12-16", "2026-12-16").ok, true);
  assert.equal(parseApiRange("2026-01-01", "2026-04-04", "2026-01-01").ok, false);
  assert.equal(parseApiRange("2026-12-31", "2026-12-01", "2026-12-01").ok, false);
  assert.equal(formatSpan("08:00", "16:00"), "08–16");
  assert.equal(formatHours(7.5), "7,5h");
  assert.equal(formatLong("2026-12-14"), "14. prosinca 2026.");
  assert.equal(formatRangeLabel("2026-12-01", "2026-12-14"), "1.–14. prosinca 2026.");
  assert.equal(formatMonthTitle("2026-12-01"), "Prosinac 2026.");
  assert.equal(zagrebToday(new Date("2026-06-21T22:30:00.000Z")), "2026-06-22");
});

test("owners, admins and managers delete any entry; employees delete only their own", () => {
  assert.equal(canDeleteTimeEntry({ id: "owner", role: "OWNER" }, { userId: "ana" }), true);
  assert.equal(canDeleteTimeEntry({ id: "admin", role: "ADMIN" }, { userId: "ana" }), true);
  assert.equal(canDeleteTimeEntry({ id: "lead", role: "MANAGER" }, { userId: "ana" }), true);
  assert.equal(canDeleteTimeEntry({ id: "ana", role: "EMPLOYEE" }, { userId: "ana" }), true);
  assert.equal(canDeleteTimeEntry({ id: "ana", role: "EMPLOYEE" }, { userId: "ivo" }), false);
});

test("employees only see their own attendance and managers stay inside assigned locations", () => {
  const employee = { id: "ana", role: "EMPLOYEE" as const, locationIds: ["loc-1"], managesAllLocations: false };
  const manager = { id: "lead", role: "MANAGER" as const, locationIds: ["loc-1"], managesAllLocations: false };
  const owner = { id: "own", role: "OWNER" as const, locationIds: ["loc-1", "loc-2"], managesAllLocations: true };
  assert.equal(attendanceOwnOnly(employee), true);
  assert.equal(attendanceOwnOnly(manager), false);
  assert.deepEqual(attendanceLocationIds(manager), ["loc-1"]);
  assert.deepEqual(attendanceLocationIds(manager, "loc-1"), ["loc-1"]);
  assert.deepEqual(attendanceLocationIds(manager, "loc-2"), []);
  assert.equal(attendanceLocationIds(owner), null);
  assert.deepEqual(attendanceLocationIds(owner, "loc-2"), ["loc-2"]);
});

test("employees cannot rewrite historical hours or overtime", () => {
  const startedYesterday = new Date("2026-12-18T08:00:00.000Z");
  const startedToday = new Date("2026-12-19T08:00:00.000Z");
  const now = new Date("2026-12-19T12:00:00.000Z");
  assert.equal(employeeMayMutateWorkDate("2026-12-18", "2026-12-19"), false);
  assert.equal(employeeMayMutateWorkDate("2026-12-19", "2026-12-19"), true);
  assert.equal(canMutateTimeEntry({ id: "ana", role: "EMPLOYEE" }, { userId: "ana", startedAt: startedYesterday }, now), false);
  assert.equal(canMutateTimeEntry({ id: "ana", role: "EMPLOYEE" }, { userId: "ana", startedAt: startedToday }, now), true);
  assert.equal(canMutateTimeEntry({ id: "lead", role: "MANAGER" }, { userId: "ana", startedAt: startedYesterday }, now), true);
});
