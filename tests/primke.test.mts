import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { canApproveGoodsReceipt, canBookGoodsReceipt, canCreateGoodsReceipt } from "../lib/permissions.ts";
import {
  assertTransition,
  bookingReference,
  canApproveGoodsReceipt as rulesCanApprove,
  canBookGoodsReceipt as rulesCanBook,
  canRejectGoodsReceipt,
  formatReceiptNumber,
  lineTotals,
  nextReceiptNumber,
  nextStatus,
  receiptTotals,
  receiptYear,
} from "../lib/primke-rules.ts";

test("receipt numbers are sequential per year and keep four digits", () => {
  assert.equal(formatReceiptNumber(2026, 1), "2026-0001");
  assert.equal(nextReceiptNumber(2026, []), "2026-0001");
  assert.equal(nextReceiptNumber(2026, ["2026-0001", "2026-0002", "2025-0099"]), "2026-0003");
  assert.equal(nextReceiptNumber(2026, ["2026-0009", "2026-0010"]), "2026-0011");
  assert.equal(nextReceiptNumber(2027, ["2026-0100"]), "2027-0001");
  assert.equal(receiptYear("2026-12-19"), 2026);
  assert.equal(receiptYear("19.12.2026"), null);
  assert.equal(bookingReference("2026-0001"), "Primka 2026-0001");
});

test("VAT and gross totals use cent rounding from net unit prices", () => {
  assert.deepEqual(lineTotals(2, 10, 25), { lineNet: 20, lineVat: 5, lineGross: 25 });
  assert.deepEqual(lineTotals(1.5, 3.33, 13), { lineNet: 5, lineVat: 0.65, lineGross: 5.65 });
  assert.deepEqual(lineTotals(3, 1.11, 5), { lineNet: 3.33, lineVat: 0.17, lineGross: 3.5 });
  assert.deepEqual(lineTotals(1, 10, 0), { lineNet: 10, lineVat: 0, lineGross: 10 });
  assert.deepEqual(
    receiptTotals([
      { lineNet: 20, lineVat: 5, lineGross: 25 },
      { lineNet: 5, lineVat: 0.65, lineGross: 5.65 },
    ]),
    { totalNet: 25, totalVat: 5.65, totalGross: 30.65 },
  );
});

test("only OWNER, MANAGER and ADMIN can approve, reject or book a receipt", () => {
  for (const role of ["OWNER", "MANAGER", "ADMIN"] as const) {
    assert.equal(canApproveGoodsReceipt(role), true);
    assert.equal(canBookGoodsReceipt(role), true);
    assert.equal(rulesCanApprove(role), true);
    assert.equal(rulesCanBook(role), true);
    assert.equal(canRejectGoodsReceipt(role), true);
  }
  assert.equal(canCreateGoodsReceipt("EMPLOYEE"), true);
  assert.equal(canApproveGoodsReceipt("EMPLOYEE"), false);
  assert.equal(canBookGoodsReceipt("EMPLOYEE"), false);
  assert.equal(canRejectGoodsReceipt("EMPLOYEE"), false);
  assert.throws(() => assertTransition("PENDING_APPROVAL", "approve", "EMPLOYEE"), /odobriti/);
  assert.throws(() => assertTransition("PENDING_APPROVAL", "reject", "EMPLOYEE"), /odbiti/);
  assert.throws(() => assertTransition("APPROVED", "book", "EMPLOYEE"), /skladište/);
});

test("a receipt cannot be booked before approval and cannot be booked twice", () => {
  assert.equal(nextStatus("DRAFT", "submit"), "PENDING_APPROVAL");
  assert.equal(nextStatus("PENDING_APPROVAL", "approve"), "APPROVED");
  assert.equal(nextStatus("APPROVED", "book"), "BOOKED");
  assert.equal(nextStatus("DRAFT", "book"), null);
  assert.equal(nextStatus("PENDING_APPROVAL", "book"), null);
  assert.equal(nextStatus("REJECTED", "book"), null);
  assert.equal(nextStatus("BOOKED", "book"), null);
  assert.throws(() => assertTransition("DRAFT", "book", "OWNER"), /nakon odobrenja/);
  assert.throws(() => assertTransition("PENDING_APPROVAL", "book", "MANAGER"), /nakon odobrenja/);
  assert.throws(() => assertTransition("BOOKED", "book", "ADMIN"), /već unesena/);
  assert.equal(assertTransition("APPROVED", "book", "OWNER"), "BOOKED");
  assert.equal(assertTransition("PENDING_APPROVAL", "approve", "MANAGER"), "APPROVED");
  assert.equal(assertTransition("REJECTED", "submit", "EMPLOYEE"), "PENDING_APPROVAL");
});

test("manual Primke SQL matches the migration checksum and stays additive", () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261219153000_primke_module/migration.sql", import.meta.url));
  const manual = readFileSync(new URL("../prisma/manual/20261219153000_primke_module.sql", import.meta.url), "utf8");
  const checksum = createHash("sha256").update(migration).digest("hex");
  assert.match(manual, new RegExp(checksum));
  assert.match(manual, /CREATE TABLE IF NOT EXISTS "GoodsReceipt"/);
  assert.match(manual, /CREATE TABLE IF NOT EXISTS "GoodsReceiptItem"/);
  assert.match(manual, /ALTER TABLE "GoodsReceipt" ENABLE ROW LEVEL SECURITY;/);
  assert.match(manual, /ALTER TABLE "GoodsReceiptItem" ENABLE ROW LEVEL SECURITY;/);
  assert.match(manual, /ADD COLUMN IF NOT EXISTS "goodsReceiptId"/);
  assert.doesNotMatch(manual, /CREATE POLICY/i);
  assert.doesNotMatch(manual, /FORCE ROW LEVEL SECURITY/i);
});
