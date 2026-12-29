import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { canImportWoltFinance, canManageWolt } from "../lib/permissions.ts";
import {
  commissionCheck,
  mapWoltBrandName,
  parseImportBody,
  parseSettlementPeriod,
  payoutFormula,
  payoutMatches,
  resolveFinanceFilter,
  summarizeFinance,
} from "../lib/wolt-finance-rules.ts";

const samplePeriod = {
  period_id: "ZAP_Street_Food__2026-12-21__2026-12-25",
  brand_wolt: "ZAP Street Food",
  brand: "Zap Street Food",
  location: "Pogon",
  period_from: "2026-12-21",
  period_to: "2026-12-25",
  month: "2026-12",
  currency: "EUR",
  extra_unknown: "ignore-me",
  payout_report: {
    document_date: "2026-12-26",
    gross_sales: 100,
    payout_corrections: 5,
    corrections_additions_gross: 5,
    corrections_deductions_gross: 0,
    correction_lines: [{ description: "Ispravak", net: 4.42, vat: 0.58, gross: 5 }],
    wolt_invoice_deducted: -30,
    net_payout: 75,
  },
  wolt_invoice: {
    document_number: "WR-1",
    document_date: "2026-12-26",
    invoice_total_net: 24,
    invoice_total_vat: 6,
    invoice_total_gross: 30,
    commission_net: 20,
    commission_vat: 5,
    commission_gross: 25,
    commission_base_gross: 80,
    lines: [{
      line_no: 1,
      section: "Provizija",
      kind: "commission_delivery",
      description: "Dostava",
      rate_pct: 25,
      base_sales_gross: 80,
      net: 20,
      vat_rate_pct: 25,
      vat: 5,
      gross: 25,
    }],
  },
  sales_report: {
    document_number: "WR-1",
    document_date: "2026-12-26",
    sales_total_gross: 100,
    sales_total_net: 88.5,
    order_count: 2,
    orders_wolt_plus: 1,
    orders_pickup: 0,
    orders: [{
      date: "2026-12-21",
      time: "12:01:02",
      seq: 1,
      wolt_plus: true,
      wolt_order_id: "wolt-1",
      value_gross: 50,
      value_net: 44.25,
      delivery_type: "Dostava",
    }],
  },
  summary: {
    prihod_gross_sales: 100,
    rashod_commission_net: 20,
    rashod_commission_gross: 25,
    rashod_wolt_invoice_total_gross: 30,
    net_payout: 75,
    effective_commission_pct_net_of_gross_sales: 20,
  },
  validation: { ok: true, issues: [], formula: "net_payout = gross_sales + payout_corrections + wolt_invoice_deducted" },
};

test("Wolt finance is visible to owner, admin and manager; import is owner/admin only", () => {
  assert.equal(canManageWolt("OWNER"), true);
  assert.equal(canManageWolt("ADMIN"), true);
  assert.equal(canManageWolt("MANAGER"), true);
  assert.equal(canManageWolt("EMPLOYEE"), false);
  assert.equal(canImportWoltFinance("OWNER"), true);
  assert.equal(canImportWoltFinance("ADMIN"), true);
  assert.equal(canImportWoltFinance("MANAGER"), false);
  assert.equal(canImportWoltFinance("EMPLOYEE"), false);
});

test("brand names from Wolt map onto the three Pogon brands", () => {
  assert.equal(mapWoltBrandName("ZAP Kitchen", null), "Zap Kitchen and Bar");
  assert.equal(mapWoltBrandName("ZAP Street Food", null), "Zap Street Food");
  assert.equal(mapWoltBrandName("ZAP Pancakes", null), "Zapalačinke");
  assert.equal(mapWoltBrandName("ZAP Kitchen", "Zap Kitchen and Bar"), "Zap Kitchen and Bar");
});

test("payout formula and commission base times rate stay within cents", () => {
  assert.equal(payoutFormula(100, 5, -30), 75);
  assert.equal(payoutMatches(75, 100, 5, -30), true);
  assert.equal(payoutMatches(70, 100, 5, -30), false);
  assert.deepEqual(commissionCheck(80, 25, 20), { expected: 20, ok: true });
  assert.equal(commissionCheck(80, 25, 18).ok, false);
});

test("settlement parser ignores unknown fields and accepts signed money", () => {
  const parsed = parseSettlementPeriod(samplePeriod);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.value.brandName, "Zap Street Food");
  assert.equal(parsed.value.netPayout, 75);
  assert.equal(parsed.value.woltInvoiceDeducted, -30);
  assert.equal(parsed.value.validationOk, true);
  assert.equal(parsed.value.lines.length, 1);
  assert.equal(parsed.value.orders[0]?.woltOrderId, "wolt-1");
  const broken = parseSettlementPeriod({ ...samplePeriod, payout_report: { ...samplePeriod.payout_report, net_payout: 10 } });
  assert.equal(broken.ok, true);
  if (broken.ok) assert.equal(broken.value.validationOk, false);
});

test("import body rejects oversized batches and accepts notices and gaps", () => {
  const tooMany = parseImportBody({ periods: Array.from({ length: 9 }, () => samplePeriod) });
  assert.equal(tooMany.ok, false);
  const parsed = parseImportBody({
    periods: [samplePeriod],
    notices: [{ gmail_message_id: "abc", rate_from_pct: 27, rate_to_pct: 25, email_date: "2025-06-09" }],
    gaps: [{ brand_wolt: "ZAP Kitchen", brand: "Zap Kitchen and Bar", missing_from: "2026-01-01", missing_to: "2026-01-05" }],
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.notices.length, 1);
  assert.equal(parsed.gaps[0]?.brand, "Zap Kitchen and Bar");
});

test("year filter covers the settlement history window", () => {
  const year = resolveFinanceFilter({ preset: "year", year: "2026", today: "2026-12-29" });
  assert.equal(year.ok, true);
  if (year.ok) {
    assert.equal(year.filter.from, "2026-01-01");
    assert.equal(year.filter.to, "2026-12-31");
  }
  const kpis = summarizeFinance([{
    grossSales: 100,
    commissionNet: 20,
    commissionVat: 5,
    commissionGross: 25,
    rashodTransactionFeeGross: 1,
    rashodMarketingAdsGross: 2,
    rashodEquipmentTabletGross: 0,
    rashodAdditionalFeesGross: 0,
    rashodMerchantCreditsGross: 0,
    rashodWoltInvoiceTotalGross: 30,
    payoutCorrections: 5,
    correctionsAdditionsGross: 5,
    correctionsDeductionsGross: 0,
    netPayout: 75,
    orderCount: 2,
    ordersWoltPlus: 1,
  }]);
  assert.equal(kpis.effectiveCommissionPct, 20);
  assert.equal(kpis.averageOrder, 50);
  assert.equal(kpis.woltPlusSharePct, 50);
  assert.equal(kpis.otherFeesGross, 3);
});

test("manual Wolt finance SQL matches the migration checksum and stays additive", () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261229150000_wolt_finance/migration.sql", import.meta.url));
  const manual = readFileSync(new URL("../prisma/manual/20261229150000_wolt_finance.sql", import.meta.url), "utf8");
  const checksum = createHash("sha256").update(migration).digest("hex");
  assert.match(manual, new RegExp(checksum));
  assert.match(manual, /CREATE TABLE IF NOT EXISTS "WoltSettlementPeriod"/);
  assert.match(manual, /CREATE TABLE IF NOT EXISTS "WoltInvoiceLine"/);
  assert.match(manual, /CREATE TABLE IF NOT EXISTS "WoltPayoutCorrection"/);
  assert.match(manual, /CREATE TABLE IF NOT EXISTS "WoltOrder"/);
  assert.match(manual, /CREATE TABLE IF NOT EXISTS "WoltCommissionNotice"/);
  assert.match(manual, /CREATE TABLE IF NOT EXISTS "WoltSettlementGap"/);
  assert.match(manual, /ENABLE ROW LEVEL SECURITY/);
  assert.doesNotMatch(manual, /DROP TABLE/i);
  assert.doesNotMatch(manual, /CREATE POLICY/i);
  assert.doesNotMatch(manual, /INSERT INTO "WoltSettlementPeriod"/i);
});
