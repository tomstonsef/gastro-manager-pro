import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { logoSrc } from "../lib/brand.ts";
import { canManageWolt } from "../lib/permissions.ts";
import {
  ZAP_WOLT_PRESETS,
  brandSlug,
  formatEur,
  inclusiveDays,
  isCommissionOverride,
  monthBounds,
  preferredWoltLocation,
  previousMonthBounds,
  readBrandPost,
  readEntryCreate,
  readEntryPatch,
  resolvePeriod,
  settleEntry,
  summarizeWolt,
  woltCsv,
  zapBrandRecords,
  type WoltEntryView,
} from "../lib/wolt-rules.ts";

test("owners, admins and managers manage Wolt; employees cannot view financials", () => {
  assert.equal(canManageWolt("OWNER"), true);
  assert.equal(canManageWolt("ADMIN"), true);
  assert.equal(canManageWolt("MANAGER"), true);
  assert.equal(canManageWolt("EMPLOYEE"), false);
});

test("commission and net payout use cent rounding, including an override", () => {
  assert.deepEqual(settleEntry({ grossSales: 100, commissionRate: 30, promoFee: 0 }), { commissionAmount: 30, netPayout: 70 });
  assert.deepEqual(settleEntry({ grossSales: 10.5, commissionRate: 30, promoFee: 0 }), { commissionAmount: 3.15, netPayout: 7.35 });
  assert.deepEqual(settleEntry({ grossSales: 19.99, commissionRate: 30, promoFee: 0 }), { commissionAmount: 6, netPayout: 13.99 });
  assert.deepEqual(settleEntry({ grossSales: 100, commissionRate: 30, commissionAmount: 5, promoFee: 2 }), { commissionAmount: 5, netPayout: 93 });
  assert.equal(isCommissionOverride(100, 30, 30), false);
  assert.equal(isCommissionOverride(100, 30, 5), true);
  assert.deepEqual(summarizeWolt([
    { ordersCount: 2, grossSales: 10, commissionAmount: 3, promoFee: 1, netPayout: 6 },
    { ordersCount: 0, grossSales: 0, commissionAmount: 0, promoFee: 0, netPayout: 0 },
  ]), { grossSales: 10, ordersCount: 2, averageOrder: 5, fees: 4, netPayout: 6 });
  assert.equal(summarizeWolt([]).averageOrder, 0);
  assert.equal(formatEur(1234.5), "1.234,50 €");
  assert.equal(formatEur(-2), "-2,00 €");
});

test("period defaults to the current month and prefers Pogon", () => {
  assert.deepEqual(monthBounds("2026-12-16"), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(previousMonthBounds("2026-12-16"), { from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(monthBounds("2024-02-16"), { from: "2024-02-01", to: "2024-02-29" });
  assert.deepEqual(resolvePeriod({ preset: "month", today: "2026-12-16" }), { ok: true, from: "2026-12-01", to: "2026-12-31", preset: "month" });
  assert.equal(resolvePeriod({ preset: "custom", from: "2026-12-31", to: "2026-12-01", today: "2026-12-16" }).ok, false);
  assert.equal(resolvePeriod({ preset: "custom", from: "2026-01-01", to: "2027-01-02", today: "2026-12-16" }).ok, false);
  assert.equal(inclusiveDays("2026-12-01", "2026-12-31"), 31);
  const locations = [{ id: "kitchen", name: "Zap Kitchen and Bar" }, { id: "pogon", name: "Pogon" }];
  assert.equal(preferredWoltLocation(locations)?.id, "pogon");
  assert.equal(preferredWoltLocation([{ id: "kitchen", name: "Zap Kitchen and Bar" }])?.id, "kitchen");
  assert.equal(preferredWoltLocation([]), null);
});

test("the three ZAP brands use the real logo files and create no sales", () => {
  assert.deepEqual(ZAP_WOLT_PRESETS.map((brand) => brand.name), ["Zap Kitchen and Bar", "Zap Street Food", "Zapalačinke"]);
  assert.equal(logoSrc("kitchen-bar"), "/brand/zap-kitchen-bar.webp");
  assert.equal(logoSrc("street-food"), "/brand/zap-street-food.webp");
  assert.equal(logoSrc("pancakes"), "/brand/zap-pancakes.webp");
  for (const brand of ZAP_WOLT_PRESETS) {
    assert.equal(logoSrc(brand.logoKey), `/brand/zap-${brand.logoKey}.webp`);
    assert.equal(existsSync(new URL(`../public/brand/zap-${brand.logoKey}.webp`, import.meta.url)), true);
    assert.equal(existsSync(new URL(`../public/brand/zap-${brand.logoKey}.png`, import.meta.url)), true);
  }
  assert.equal(brandSlug("Zapalačinke"), "zapalacinke");
  const records = zapBrandRecords("loc_pogon");
  assert.equal(records.length, 3);
  assert.equal(records.every((record) => record.locationId === "loc_pogon" && record.commissionRate === 30 && record.isActive), true);
  assert.equal(JSON.stringify(records).includes("grossSales"), false);
  assert.equal(JSON.stringify(records).includes("ordersCount"), false);
  const setup = readBrandPost({ preset: "zap", locationId: "clocation1" });
  assert.deepEqual(setup, { kind: "setup", locationId: "clocation1" });
});

test("entry parsing calculates commission unless an amount is supplied", () => {
  const created = readEntryCreate({
    brandId: "cbrand123",
    entryDate: "2026-12-16",
    ordersCount: "4",
    grossSales: "80,00",
    commissionRate: "30",
    promoFee: "1,50",
    payoutStatus: "PENDING",
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(created.value.commissionAmount, null);
  assert.deepEqual(settleEntry(created.value), { commissionAmount: 24, netPayout: 54.5 });
  const overridden = readEntryPatch({ commissionAmount: "10", payoutStatus: "PAID" });
  assert.equal(overridden.ok, true);
  if (!overridden.ok) return;
  assert.equal(overridden.value.commissionAmount, 10);
  assert.equal(overridden.value.payoutStatus, "PAID");
  assert.equal(readEntryCreate({ brandId: "cbrand123", entryDate: "2026-02-31", ordersCount: 1, grossSales: 1 }).ok, false);
  assert.equal(readEntryCreate({ brandId: "cbrand123", entryDate: "2026-12-16", ordersCount: -1, grossSales: 1 }).ok, false);
});

test("CSV quotes accounting fields and does not invent rows", () => {
  const row: WoltEntryView = {
    id: "centry123",
    brandId: "cbrand123",
    brandName: "Zapalačinke",
    locationId: "clocation1",
    locationName: "Pogon",
    entryDate: "2026-12-16",
    ordersCount: 3,
    grossSales: 40,
    commissionRate: 30,
    commissionAmount: 12,
    promoFee: 0,
    netPayout: 28,
    payoutStatus: "PENDING",
    note: '=cmd|"x"',
    commissionOverridden: false,
  };
  const csv = woltCsv([row]);
  assert.match(csv.split("\n")[0], /^datum,brend,/);
  assert.match(csv, /Zapalačinke/);
  assert.match(csv, /"40,00"/);
  assert.match(csv, /Na čekanju/);
  assert.match(csv, /"'=cmd\|""x"""/);
  assert.equal(woltCsv([]).split("\n").length, 1);
});

test("manual Wolt SQL matches the migration checksum and stays additive", () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261216235000_wolt_module/migration.sql", import.meta.url));
  const manual = readFileSync(new URL("../prisma/manual/20261216235000_wolt_module.sql", import.meta.url), "utf8");
  const checksum = createHash("sha256").update(migration).digest("hex");
  assert.match(manual, new RegExp(checksum));
  assert.match(manual, /ALTER TABLE "WoltBrand" ENABLE ROW LEVEL SECURITY;/);
  assert.match(manual, /ALTER TABLE "WoltEntry" ENABLE ROW LEVEL SECURITY;/);
  assert.doesNotMatch(manual, /CREATE POLICY/i);
  assert.doesNotMatch(manual, /FORCE ROW LEVEL SECURITY/i);
  assert.match(manual, /CREATE TABLE IF NOT EXISTS "WoltBrand"/);
  assert.match(manual, /CREATE TABLE IF NOT EXISTS "WoltEntry"/);
  assert.match(manual, /"commissionRate" DECIMAL\(5,2\) NOT NULL DEFAULT 30\.00/);
  assert.doesNotMatch(manual, /INSERT INTO "WoltBrand"/i);
  assert.doesNotMatch(manual, /INSERT INTO "WoltEntry"/i);
});
