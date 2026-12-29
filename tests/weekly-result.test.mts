import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { canManageCompany, canManageFinance } from "../lib/permissions.ts";
import {
  expandDailySalesRow,
  fixedCostOnDay,
  isWoltPayment,
  isoWeekYear,
  isoWeeksOfYear,
  parseDailySalesImport,
  parseWeekKey,
  payrollSourceForMonth,
  rollupWeek,
  spreadEvenly,
  emptyDay,
  estimateNetFromGross,
  fixedCostBasisAmount,
  parseBasis,
  purchaseAmounts,
  basisLabel,
} from "../lib/weekly-result-rules.ts";

test("RBAC lets owners, admins and managers open weekly result; import stays owner/admin", () => {
  assert.equal(canManageFinance("OWNER"), true);
  assert.equal(canManageFinance("ADMIN"), true);
  assert.equal(canManageFinance("MANAGER"), true);
  assert.equal(canManageFinance("EMPLOYEE"), false);
  assert.equal(canManageCompany("MANAGER"), false);
  assert.equal(canManageCompany("OWNER"), true);
});

test("ISO weeks of 2026 run Monday-Sunday and include 53 weeks", () => {
  const weeks = isoWeeksOfYear(2026);
  assert.equal(weeks.length, 53);
  assert.equal(weeks[0]?.key, "2026-W01");
  assert.equal(weeks[0]?.from, "2025-12-29");
  assert.equal(weeks[0]?.to, "2026-01-04");
  assert.equal(weeks[52]?.key, "2026-W53");
  assert.equal(weeks[52]?.from, "2026-12-28");
  assert.equal(weeks[52]?.to, "2027-01-03");
  assert.deepEqual(isoWeekYear("2026-12-29"), { year: 2026, week: 53 });
  assert.equal(parseWeekKey("2026-W12")?.from, "2026-03-16");
});

test("period amounts spread evenly and keep the remainder on the last day", () => {
  assert.deepEqual(spreadEvenly(10, 3), [3.33, 3.33, 3.34]);
  const expanded = expandDailySalesRow({
    periodFrom: "2026-03-01",
    periodTo: "2026-03-03",
    objectName: "Pogon",
    paymentType: "Kartice",
    gross: 10,
    net: 8.85,
    vat: 1.15,
    sourceRef: "mj-3",
  }, 0);
  assert.equal("error" in expanded, false);
  if (!("error" in expanded)) {
    assert.equal(expanded.rows.length, 3);
    assert.equal(expanded.rows[0]?.paymentType, "kartice");
    assert.equal(expanded.rows.reduce((sum, row) => sum + row.grossAmount, 0), 10);
  }
});

test("import parser rejects more than 2000 rows and accepts daily rows", () => {
  const tooMany = parseDailySalesImport({ rows: Array.from({ length: 2001 }, () => ({ date: "2026-01-01", objectName: "A", gross: 1 })) });
  assert.equal(tooMany.ok, false);
  const ok = parseDailySalesImport({
    rows: [{
      date: "2026-01-05",
      objectName: "ZAP Kitchen & Bar",
      register: "Blagajna 1",
      paymentType: "Wolt",
      receiptCount: 4,
      net: 100,
      vat: 13,
      pnp: 3,
      gross: 116,
      sourceRef: "r1",
    }],
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.rows[0]?.date, "2026-01-05");
    assert.equal(ok.rows[0]?.register, "Blagajna 1");
    assert.equal(ok.rows[0]?.paymentType, "wolt");
    assert.equal(ok.rows[0]?.receiptCount, 4);
    assert.equal(ok.rows[0]?.pnpAmount, 3);
    assert.equal(ok.rows[0]?.grossAmount, 116);
    assert.equal(isWoltPayment(ok.rows[0]?.paymentType ?? ""), true);
  }
});

test("fixed monthly cost prorates by days in month and payroll prefers manual override", () => {
  const daily = fixedCostOnDay({ amount: 310, frequency: "MONTHLY", validFrom: "2026-01-01", validTo: null }, "2026-01-15");
  assert.equal(daily, 10);
  assert.equal(payrollSourceForMonth({ hasManual: true, hasFinancePlace: true, contractTotal: 1000 }), "MANUAL");
  assert.equal(payrollSourceForMonth({ hasManual: false, hasFinancePlace: true, contractTotal: 1000 }), "FINANCE");
  assert.equal(payrollSourceForMonth({ hasManual: false, hasFinancePlace: false, contractTotal: 1000 }), "CONTRACTS");
});

test("week rollup skips Wolt revenue when it is already in Remaris and flags missing till sales", () => {
  const week = parseWeekKey("2026-W02");
  assert.ok(week);
  const days = new Map();
  for (const date of ["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09", "2026-01-10", "2026-01-11"]) {
    const day = emptyDay(date);
    day.remarisRevenue = 200;
    day.remarisWoltRevenue = 50;
    day.woltRevenue = 100;
    day.woltCommissionGross = 20;
    day.supplierSpend = 30;
    day.payroll = 40;
    day.hasRemarisSales = true;
    days.set(date, day);
  }
  const withWolt = rollupWeek(week!, days, [], { woltInRemaris: false, locationScoped: false });
  assert.equal(withWolt.woltRevenue, 700);
  assert.equal(withWolt.revenue, 2100);
  const hidden = rollupWeek(week!, days, [], { woltInRemaris: true, locationScoped: false });
  assert.equal(hidden.woltRevenue, 0);
  assert.equal(hidden.remarisWoltRevenue, 350);
  assert.equal(hidden.woltSharePct, 25);
  assert.equal(hidden.revenue, 1400);
  assert.equal(hidden.woltCosts, 140);
  assert.equal(hidden.result, 770);
});

test("net basis helpers estimate purchase VAT and deduct recoverable fixed-cost VAT", () => {
  assert.equal(parseBasis(null), "net");
  assert.equal(parseBasis("gross"), "gross");
  assert.equal(basisLabel("net"), "bez PDV-a");
  assert.equal(basisLabel("gross"), "s PDV-om");
  const estimated = purchaseAmounts({ gross: 100, net: 100, vat: 0, vatSplitKnown: false, ratePct: 13 });
  assert.equal(estimated.estimated, true);
  assert.equal(estimated.net, 100);
  assert.equal(estimated.vat, 13);
  assert.equal(estimated.gross, 113);
  const real = purchaseAmounts({ gross: 113, net: 100, vat: 13, vatSplitKnown: true, ratePct: 25 });
  assert.equal(real.estimated, false);
  assert.equal(real.net, 100);
  assert.deepEqual(estimateNetFromGross(125, 25), { net: 100, vat: 25 });
  assert.equal(fixedCostBasisAmount({ gross: 125, vatAmount: 25, vatDeductible: true, basis: "net" }).cost, 100);
  assert.equal(fixedCostBasisAmount({ gross: 125, vatAmount: 25, vatDeductible: false, basis: "net" }).cost, 125);
  assert.equal(fixedCostBasisAmount({ gross: 125, vatAmount: 25, vatDeductible: true, basis: "gross" }).cost, 125);
});

test("manual SQL and nav label exist for the weekly result module", () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261229160000_weekly_result/migration.sql", import.meta.url));
  const sql = readFileSync(new URL("../prisma/manual/20261229160000_weekly_result.sql", import.meta.url), "utf8");
  const shell = readFileSync(new URL("../components/AppShell.tsx", import.meta.url), "utf8");
  const checksum = createHash("sha256").update(migration).digest("hex");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "RemarisDailySales"/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "RemarisObjectMap"/);
  assert.match(sql, /"register" TEXT NOT NULL DEFAULT ''/);
  assert.match(sql, /"pnpAmount" DECIMAL\(12,2\) NOT NULL DEFAULT 0/);
  assert.match(sql, /DEFAULT true/);
  assert.match(sql, new RegExp(checksum));
  assert.match(sql, /20261229160000_weekly_result/);
  assert.match(shell, /Tjedni rezultat/);
  assert.match(shell, /\/weekly-result/);
  const netMigration = readFileSync(new URL("../prisma/migrations/20261229170000_weekly_result_net_basis/migration.sql", import.meta.url));
  const netSql = readFileSync(new URL("../prisma/manual/20261229170000_weekly_result_net_basis.sql", import.meta.url), "utf8");
  const netChecksum = createHash("sha256").update(netMigration).digest("hex");
  assert.match(netSql, /purchaseVatRatePct/);
  assert.match(netSql, /vatSplitKnown/);
  assert.match(netSql, /vatDeductible/);
  assert.match(netSql, /Do not rewrite RemarisSupplierSpend amounts/);
  const spending = readFileSync(new URL("../app/supplier-spending/SupplierSpendingBoard.tsx", import.meta.url), "utf8");
  assert.match(spending, /BEZ PDV-a/);
  assert.match(spending, /Neto \(bez PDV-a\)/);
  assert.match(netSql, new RegExp(netChecksum));
  const board = readFileSync(new URL("../app/weekly-result/WeeklyResultBoard.tsx", import.meta.url), "utf8");
  assert.match(board, /bez PDV-a/);
  assert.match(board, /s PDV-om/);
  assert.match(board, /PDV OBVEZA \(PROCJENA\)/);
});
