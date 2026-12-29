import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forecastDay, forecastRange, mapeAccuracy, parseOrderHour } from "../lib/forecast-rules.ts";
import { checkLabourLaw } from "../lib/labour-law.ts";
import { canApprovePurchaseOrder, canLogWaste, canManagePhase2Ops } from "../lib/permissions.ts";
import { defaultPhase2Settings } from "../lib/phase2-rules.ts";
import { canTransitionOrder, suggestedOrderQty } from "../lib/purchase-order-rules.ts";
import { employerHourlyCost, rosterDayPlan } from "../lib/roster-plan-rules.ts";
import { parseWasteReason, wasteNetCost, weeklyWasteTotals } from "../lib/waste-rules.ts";
import { allocatePeriodToWeek, commissionRateChanged, woltContribution } from "../lib/wolt-profit-rules.ts";

test("RBAC lets managers open phase 2 ops and employees log waste", () => {
  assert.equal(canManagePhase2Ops("MANAGER"), true);
  assert.equal(canManagePhase2Ops("EMPLOYEE"), false);
  assert.equal(canLogWaste("EMPLOYEE"), true);
  assert.equal(canApprovePurchaseOrder("MANAGER"), true);
});

test("forecast uses same weekday history, holidays and reports MAPE", () => {
  const history = [
    { date: "2026-12-01", locationId: "k", net: 100, woltNet: 20 },
    { date: "2026-12-08", locationId: "k", net: 120, woltNet: 20 },
    { date: "2026-12-15", locationId: "k", net: 140, woltNet: 30 },
    { date: "2026-12-22", locationId: "k", net: 160, woltNet: 40 },
  ];
  const point = forecastDay({ date: "2026-12-29", locationId: "k", history, actual: { date: "2026-12-29", locationId: "k", net: 150, woltNet: 30 } });
  assert.ok(point.forecastNet > 100);
  assert.equal(point.actualNet, 150);
  const range = forecastRange({ from: "2026-12-22", to: "2026-12-22", locationId: "k", history, actuals: history });
  const accuracy = mapeAccuracy(range.points);
  assert.ok(accuracy.comparedDays >= 1);
  assert.equal(parseOrderHour("18:42"), 18);
});

test("labour law warns without blocking on rest, weekly hours and minors", () => {
  const settings = defaultPhase2Settings();
  const warnings = checkLabourLaw({
    shifts: [
      { id: "1", userId: "u1", fullName: "Ana", startsAt: new Date("2026-12-21T08:00:00Z"), endsAt: new Date("2026-12-21T20:00:00Z"), kind: "WORK" },
      { id: "2", userId: "u1", fullName: "Ana", startsAt: new Date("2026-12-22T06:00:00Z"), endsAt: new Date("2026-12-22T14:00:00Z"), kind: "WORK" },
    ],
    settings,
    dateOfBirthByUser: new Map([["u1", "2010-05-01"]]),
  });
  assert.ok(warnings.some((warning) => warning.code === "DAILY_REST"));
  assert.ok(warnings.some((warning) => warning.code === "MINOR_DAILY" || warning.code === "MINOR_NIGHT" || warning.code === "NIGHT_WORK"));
});

test("roster labour percent uses employer hourly cost and 30 percent target", () => {
  const hourly = employerHourlyCost({ salaryCents: 174000, employerContributionPct: 16.5, monthlyHours: 174 });
  assert.equal(hourly, 11.65);
  const day = rosterDayPlan({
    date: "2026-12-29",
    locationId: "k",
    plannedHours: 20,
    plannedLabourCost: 233,
    forecastNet: 1000,
    targetPct: 30,
    missingWageCount: 0,
  });
  assert.equal(day.labourPct, 23.3);
  assert.equal(day.overTarget, false);
});

test("order suggestion uses par, stock and forecast consumption", () => {
  const suggested = suggestedOrderQty({ onHand: 2, minQuantity: 3, parQuantity: 8, forecastUse: 4 });
  assert.equal(suggested.qty, 10);
  assert.equal(canTransitionOrder("DRAFT", "PENDING_APPROVAL"), true);
  assert.equal(canTransitionOrder("DRAFT", "MANUALLY_SENT"), false);
  assert.equal(canTransitionOrder("APPROVED", "MANUALLY_SENT"), true);
});

test("waste reasons and weekly totals stay on net cost", () => {
  assert.equal(parseWasteReason("isteklo"), "ISTEKLO");
  assert.equal(wasteNetCost(2, 3.5), 7);
  const totals = weeklyWasteTotals([
    { occurredOn: "2026-12-28", netCost: 7, reason: "ISTEKLO" },
    { occurredOn: "2026-12-29", netCost: 3, reason: "KVAR" },
  ]);
  assert.equal(totals.totalNet, 10);
  assert.equal(totals.byReason.ISTEKLO, 7);
});

test("wolt contribution subtracts commission, fees and theoretical food cost", () => {
  const row = woltContribution({ netRevenue: 1000, commissionNet: 300, feesNet: 40, foodCostNet: 280 });
  assert.equal(row.contribution, 380);
  assert.equal(commissionRateChanged(30, 32, 1), true);
  assert.equal(allocatePeriodToWeek({ periodFrom: "2026-12-28", periodTo: "2026-12-31", weekFrom: "2026-12-28", weekTo: "2027-01-03", amount: 40 }), 40);
});

test("manual SQL and nav labels exist for phase 2", () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261229190000_phase2_ops/migration.sql", import.meta.url));
  const sql = readFileSync(new URL("../prisma/manual/20261229190000_phase2_ops.sql", import.meta.url), "utf8");
  const shell = readFileSync(new URL("../components/AppShell.tsx", import.meta.url), "utf8");
  const checksum = createHash("sha256").update(migration).digest("hex");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "WasteEntry"/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "PurchaseOrder"/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "Phase2Settings"/);
  assert.match(sql, /MANUALLY_SENT/);
  assert.match(sql, /never sent|nikad ne šalje|Do not import production data/i);
  assert.match(sql, new RegExp(checksum));
  assert.match(shell, /\/forecast/);
  assert.match(shell, /\/roster-plan/);
  assert.match(shell, /\/orders/);
  assert.match(shell, /\/waste/);
  assert.match(shell, /\/wolt\/profit/);
});
