import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  accountingZipFileName,
  buildLimaniReadme,
  parseAccountingSections,
  parseYearMonth,
} from "../lib/accounting-export-rules.ts";
import { buildZipArchive, listZipEntries } from "../lib/evidencija-zip.ts";
import {
  canCancelLeave,
  canReadLeaveAttachment,
  canReadLeaveRequest,
  canSeeTeamLeave,
  employeeSafeTeamMark,
  redactLeaveForActor,
} from "../lib/leave-access.ts";
import {
  attendanceDaysForLeave,
  computeLeaveBalance,
  countWorkingDays,
  croatianHolidays,
  findLeaveOverlapWarnings,
  isWorkingDay,
  rangesOverlap,
  shiftKindForLeave,
} from "../lib/leave-rules.ts";
import {
  attendanceEmployeesForNn55,
  buildNn55Sheet,
  nightMinutes,
  nn55FileName,
  nn55Workbook,
} from "../lib/nn55-export.ts";
import { canExportAccounting, canManageLeave } from "../lib/permissions.ts";

const employee = { id: "ana", role: "EMPLOYEE" as const, companyId: "co", locationIds: ["loc-1"], managesAllLocations: false };
const other = { id: "ivo", role: "EMPLOYEE" as const, companyId: "co", locationIds: ["loc-1"], managesAllLocations: false };
const manager = { id: "lead", role: "MANAGER" as const, companyId: "co", locationIds: ["loc-1"], managesAllLocations: false };

test("working days skip weekends and Croatian holidays", () => {
  assert.equal(croatianHolidays(2026)["2026-04-05"], "Uskrs");
  assert.equal(croatianHolidays(2026)["2026-04-06"], "Uskrsni ponedjeljak");
  assert.equal(isWorkingDay("2026-12-19"), false);
  assert.equal(isWorkingDay("2026-12-18"), true);
  assert.equal(isWorkingDay("2026-12-25"), false);
  assert.equal(countWorkingDays("2026-12-21", "2026-12-25"), 4);
  assert.deepEqual(attendanceDaysForLeave("GO", "2026-12-24", "2026-12-27"), ["2026-12-24"]);
  assert.deepEqual(attendanceDaysForLeave("BO", "2026-12-24", "2026-12-26"), ["2026-12-24", "2026-12-25", "2026-12-26"]);
  assert.equal(shiftKindForLeave("GO"), "ANNUAL_LEAVE");
  assert.equal(shiftKindForLeave("SL"), "DAY_OFF");
  assert.equal(shiftKindForLeave("BO"), "SICK");
  assert.equal(shiftKindForLeave("NP"), "UNPAID_LEAVE");
});

test("annual leave balance uses entitlement, carryover, approved and pending GO", () => {
  const balance = computeLeaveBalance({
    year: 2026,
    entitlementDays: 20,
    carryoverDays: 3,
    requests: [
      { type: "GO", status: "APPROVED", startDate: "2026-07-06", endDate: "2026-07-10" },
      { type: "GO", status: "PENDING", startDate: "2026-08-03", endDate: "2026-08-04" },
      { type: "BO", status: "APPROVED", startDate: "2026-03-02", endDate: "2026-03-06" },
    ],
  });
  assert.equal(balance.totalDays, 23);
  assert.equal(balance.usedDays, 5);
  assert.equal(balance.pendingDays, 2);
  assert.equal(balance.remainingDays, 16);
  assert.equal(rangesOverlap({ startDate: "2026-07-01", endDate: "2026-07-10" }, { startDate: "2026-07-10", endDate: "2026-07-12" }), true);
});

test("overlap warnings group people from the same role or job title", () => {
  const warnings = findLeaveOverlapWarnings([
    { id: "1", userId: "ana", fullName: "Ana", role: "EMPLOYEE", jobTitle: "Kuhar", type: "GO", startDate: "2026-07-06", endDate: "2026-07-08", status: "PENDING" },
    { id: "2", userId: "ivo", fullName: "Ivo", role: "EMPLOYEE", jobTitle: "Kuhar", type: "SL", startDate: "2026-07-07", endDate: "2026-07-07", status: "APPROVED" },
    { id: "3", userId: "mia", fullName: "Mia", role: "EMPLOYEE", jobTitle: "Konobar", type: "GO", startDate: "2026-07-07", endDate: "2026-07-07", status: "PENDING" },
  ]);
  assert.equal(warnings.some((row) => row.date === "2026-07-07" && row.people.includes("Ana") && row.people.includes("Ivo")), true);
  assert.equal(warnings.some((row) => row.people.includes("Mia") && row.people.includes("Ana")), false);
});

test("employees cannot read another worker's sick leave, notes or certificates", () => {
  const sick = {
    userId: "ivo",
    locationId: "loc-1",
    type: "BO" as const,
    note: "doznaka",
    decisionNote: "ok",
    fileName: "doznaka.pdf",
    storagePath: "co/leave/ivo/doznaka.pdf",
  };
  assert.equal(canSeeTeamLeave("EMPLOYEE"), false);
  assert.equal(canReadLeaveRequest(employee, sick), false);
  assert.equal(canReadLeaveAttachment(employee, sick), false);
  assert.equal(redactLeaveForActor(employee, sick), null);
  assert.equal(canReadLeaveRequest(other, sick), true);
  assert.equal(canReadLeaveAttachment(manager, sick), true);
  assert.equal(employeeSafeTeamMark({ type: "BO", userId: "ivo" }, "ana"), null);
  assert.deepEqual(employeeSafeTeamMark({ type: "GO", userId: "ivo" }, "ana"), { type: "ODSUTAN" });
  assert.equal(canCancelLeave(employee, { ...sick, userId: "ana", status: "PENDING" }), true);
  assert.equal(canManageLeave("EMPLOYEE"), false);
  assert.equal(canExportAccounting("EMPLOYEE"), false);
  assert.equal(canExportAccounting("MANAGER"), true);
});

test("NN 55/2024 workbook excludes owners and records GO BO SL marks", () => {
  const staff = attendanceEmployeesForNn55([
    { id: "own", role: "OWNER", fullName: "Vlasnik" },
    { id: "ana", role: "EMPLOYEE", fullName: "Ana Horvat" },
    { id: "lead", role: "MANAGER", fullName: "Voditelj" },
  ]);
  assert.deepEqual(staff.map((row) => row.id), ["ana", "lead"]);
  assert.equal(nightMinutes("21:00", "23:30"), 90);
  const sheet = buildNn55Sheet({
    companyName: "PONGRAC d.o.o.",
    locationName: "Zap",
    employeeName: "Ana Horvat",
    jobTitle: "Kuhar",
    year: 2026,
    month: 12,
    logs: [{ date: "2026-12-18", startTime: "08:00", endTime: "16:00", minutes: 480, kind: "CLOCK", note: null }],
    marks: [{ date: "2026-12-21", code: "GO" }, { date: "2026-12-22", code: "BO" }, { date: "2026-12-23", code: "SL" }],
  });
  assert.equal(sheet.days.find((day) => day.date === "2026-12-21")?.mark, "GO");
  assert.equal(sheet.days.find((day) => day.date === "2026-12-18")?.regularHours, 8);
  const bytes = nn55Workbook(sheet);
  assert.equal(bytes.subarray(0, 2).toString(), "PK");
  assert.equal(nn55FileName("Ana Horvat", 2026, 12), "Ana Horvat_Evidencija_rada_2026-12.xlsx");
});

test("LIMANI ZIP name, preview flags and archive layout stay accountant-ready", () => {
  assert.equal(accountingZipFileName("PONGRAC d.o.o.", 2026, 11), "PONGRAC_LIMANI_2026-11.zip");
  assert.deepEqual(parseYearMonth("2026", "11", { year: 2026, month: 12 }), { year: 2026, month: 11 });
  assert.equal(parseAccountingSections({ documents: "0" }).documents, false);
  const zip = buildZipArchive([
    { name: "README_LIMANI.txt", data: Buffer.from(buildLimaniReadme({
      companyName: "PONGRAC d.o.o.",
      period: "2026-11-01 – 2026-11-30",
      locationName: "Sve lokacije",
      generatedAt: "2026-12-19T00:00:00.000Z",
      employeeCount: 2,
      files: ["README_LIMANI.txt", "01_Evidencija_radnog_vremena/Ana.xlsx"],
      notes: ["Preskočen nedostajući prilog doznaka.pdf."],
    }), "utf8") },
    { name: "01_Evidencija_radnog_vremena/Ana.xlsx", data: Buffer.from("xlsx") },
    { name: "MANIFEST.txt", data: Buffer.from("Preskočen nedostajući prilog doznaka.pdf.\n") },
  ]);
  const names = listZipEntries(zip).map((entry) => entry.name);
  assert.equal(names.includes("README_LIMANI.txt"), true);
  assert.equal(names.includes("01_Evidencija_radnog_vremena/Ana.xlsx"), true);
  assert.match(listZipEntries(zip)[0]!.data.toString("utf8"), /LIMANI d\.o\.o/);
});

test("leave and accounting routes enforce auth, CSRF, RBAC and GDPR", () => {
  const leaveRoute = readFileSync(new URL("../app/api/leave/route.ts", import.meta.url), "utf8");
  const leaveId = readFileSync(new URL("../app/api/leave/[id]/route.ts", import.meta.url), "utf8");
  const leaveFile = readFileSync(new URL("../app/api/leave/[id]/file/route.ts", import.meta.url), "utf8");
  const accounting = readFileSync(new URL("../app/api/accounting-export/route.ts", import.meta.url), "utf8");
  const leaveLib = readFileSync(new URL("../lib/leave.ts", import.meta.url), "utf8");
  const accountingLib = readFileSync(new URL("../lib/accounting-export.ts", import.meta.url), "utf8");
  assert.match(leaveRoute, /Prijava je obavezna/);
  assert.match(leaveRoute, /isSameOrigin/);
  assert.match(leaveId, /canManageLeave/);
  assert.match(leaveFile, /getLeaveAttachment/);
  assert.match(accounting, /canExportAccounting/);
  assert.match(accounting, /ACCOUNTING_FORBIDDEN_ERROR/);
  assert.match(accounting, /status: 403/);
  assert.match(leaveLib, /LEAVE_SYNC/);
  assert.match(leaveLib, /LEAVE_REVERT/);
  assert.match(leaveLib, /writeAudit/);
  assert.match(accountingLib, /ACCOUNTING_EXPORT/);
  assert.match(accountingLib, /attendanceEmployeesForNn55/);
  assert.match(accountingLib, /Račun \(izvan e-Računa\)/);
  assert.match(accountingLib, /04_Poslovni_dokumenti_i_racuni/);
  assert.doesNotMatch(accountingLib, /Slinavac/);
  const accountingUi = readFileSync(new URL("../app/accounting-export/AccountingExportForm.tsx", import.meta.url), "utf8");
  const accountingRules = readFileSync(new URL("../lib/accounting-export-rules.ts", import.meta.url), "utf8");
  assert.match(accountingUi, /Računi \(izvan e-Računa\)/);
  assert.match(accountingRules, /Računi \(izvan e-Računa\)/);
  assert.doesNotMatch(accountingUi, /Slinavci/);
  assert.doesNotMatch(accountingRules, /slinavci/);
  const originAt = leaveRoute.indexOf("isSameOrigin");
  const uploadAt = leaveRoute.indexOf("uploadDocumentBytes");
  assert.equal(originAt > 0 && uploadAt > originAt, true);
});

test("leave migration stays additive and enables RLS", () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261219230000_leave_accounting/migration.sql", import.meta.url), "utf8");
  const manual = readFileSync(new URL("../prisma/manual/20261219230000_leave_accounting.sql", import.meta.url), "utf8");
  const schema = readFileSync(new URL("../prisma/schema.prisma", import.meta.url), "utf8");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS "LeaveRequest"/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS "LeaveBalance"/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS "LeaveSyncDay"/);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /UNPAID_LEAVE/);
  assert.doesNotMatch(migration, /DROP TABLE/);
  assert.match(manual, /20261219230000_leave_accounting/);
  assert.match(schema, /model LeaveRequest/);
  assert.match(schema, /model LeaveBalance/);
});
