import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  HACCP_CORRECTIVE_REQUIRED,
  HACCP_CUSTOM_SUPPLIER,
  deliveryNeedsCorrective,
  employeeMayMutateHaccpDate,
  isOutOfRange,
  mergeHaccpDeliverySuppliers,
  parseTempC,
  requireCorrectiveAction,
  requireDeliveryCorrective,
  resolveHaccpDeliverySupplierName,
} from "../lib/haccp-rules.ts";
import {
  addMonthsIso,
  complianceStatus,
  isAllowedCertificate,
  parseValidityMonths,
} from "../lib/compliance-rules.ts";
import {
  canExportHaccp,
  canLogHaccp,
  canManageCompliance,
  canManageHaccp,
} from "../lib/permissions.ts";
import { buildXlsx } from "../lib/xlsx.ts";
import { daysUntilExpiry } from "../lib/ops-rules.ts";

test("out-of-range temperatures require a corrective action", () => {
  assert.equal(isOutOfRange(6, 0, 4), true);
  assert.equal(isOutOfRange(3, 0, 4), false);
  assert.equal(isOutOfRange(-16, null, -18), true);
  assert.equal(isOutOfRange(-20, null, -18), false);
  assert.equal(isOutOfRange(60, 63, null), true);
  assert.equal(isOutOfRange(65, 63, null), false);
  assert.equal(requireCorrectiveAction(true, ""), HACCP_CORRECTIVE_REQUIRED);
  assert.equal(requireCorrectiveAction(true, "ok"), HACCP_CORRECTIVE_REQUIRED);
  assert.equal(requireCorrectiveAction(true, "Premješteno u ispravni hladnjak"), null);
  assert.equal(requireCorrectiveAction(false, ""), null);
  assert.equal(parseTempC("3,5"), 3.5);
  assert.equal(parseTempC("prevruce"), null);
});

test("rejected or incomplete deliveries require a corrective action", () => {
  assert.equal(deliveryNeedsCorrective({ decision: "REJECTED", packagingOk: true, vehicleHygieneOk: true, expiryChecked: true }), true);
  assert.equal(deliveryNeedsCorrective({ decision: "ACCEPTED", packagingOk: false, vehicleHygieneOk: true, expiryChecked: true }), true);
  assert.equal(deliveryNeedsCorrective({ decision: "ACCEPTED", packagingOk: true, vehicleHygieneOk: true, expiryChecked: true }), false);
  assert.equal(requireDeliveryCorrective(true, ""), "Za odbijenu ili nesukladnu isporuku upišite korektivnu mjeru.");
  assert.equal(requireDeliveryCorrective(true, "Vraćeno dobavljaču"), null);
});

test("delivery suppliers merge catalog names with receipt and HACCP history", () => {
  assert.deepEqual(
    mergeHaccpDeliverySuppliers(
      ["  Metro  ", "Podravka", "metro", "A"],
      ["metro", "Konzum", "  ", "Vindija", "podravka", null, "K"],
    ),
    ["Konzum", "Metro", "Podravka", "Vindija"],
  );
  assert.deepEqual(mergeHaccpDeliverySuppliers([], ["Žito", "Čokolada", "Špeceraj"]), ["Čokolada", "Špeceraj", "Žito"]);
  assert.equal(resolveHaccpDeliverySupplierName("Metro", "Drugi", ["Metro", "Konzum"]), "Metro");
  assert.equal(resolveHaccpDeliverySupplierName(HACCP_CUSTOM_SUPPLIER, "  Nova pekara  ", ["Metro"]), "Nova pekara");
  assert.equal(resolveHaccpDeliverySupplierName("", "Ručni unos", ["Metro"]), "Ručni unos");
});

test("Prijem robe form lists company suppliers and still allows a custom name", () => {
  const page = readFileSync(new URL("../app/haccp/page.tsx", import.meta.url), "utf8");
  const form = readFileSync(new URL("../app/haccp/HaccpDeliveryForm.tsx", import.meta.url), "utf8");
  const helper = readFileSync(new URL("../lib/haccp.ts", import.meta.url), "utf8");
  const action = readFileSync(new URL("../app/haccp/actions.ts", import.meta.url), "utf8");
  assert.match(page, /listDeliverySuppliers/);
  assert.match(page, /HaccpDeliveryForm/);
  assert.match(form, /Odaberite dobavljača/);
  assert.match(form, /Drugi dobavljač \(ručni unos\)/);
  assert.match(form, /name="supplierName"/);
  assert.match(form, /<select/);
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.employee-form input\[type="checkbox"\]/);
  assert.match(helper, /export async function listDeliverySuppliers/);
  assert.match(helper, /prisma\.supplier\.findMany/);
  assert.match(helper, /prisma\.goodsReceipt\.groupBy/);
  assert.match(helper, /prisma\.haccpDeliveryLog\.groupBy/);
  assert.match(helper, /companyId: actor\.companyId/);
  assert.match(action, /supplierName: String\(form\.get\("supplierName"\)/);
});

test("staff cannot rewrite historical HACCP dates", () => {
  assert.equal(employeeMayMutateHaccpDate("2026-12-19", "2026-12-19"), true);
  assert.equal(employeeMayMutateHaccpDate("2026-12-18", "2026-12-19"), false);
});

test("compliance expiry buckets cover 30, 14 and 7 days", () => {
  const now = new Date("2026-12-19T10:00:00Z");
  const day = (offset: number) => new Date(Date.UTC(2026, 11, 19 + offset));
  assert.equal(complianceStatus(day(-1), now), "EXPIRED");
  assert.equal(complianceStatus(day(0), now), "EXPIRING_7D");
  assert.equal(complianceStatus(day(7), now), "EXPIRING_7D");
  assert.equal(complianceStatus(day(8), now), "EXPIRING_14D");
  assert.equal(complianceStatus(day(14), now), "EXPIRING_14D");
  assert.equal(complianceStatus(day(15), now), "EXPIRING_30D");
  assert.equal(complianceStatus(day(30), now), "EXPIRING_30D");
  assert.equal(complianceStatus(day(31), now), "VALID");
  assert.equal(daysUntilExpiry(day(7), now), 7);
  assert.equal(addMonthsIso("2026-01-31", 1), "2026-02-28");
  assert.equal(parseValidityMonths("12"), 12);
  assert.equal(parseValidityMonths("0"), null);
});

test("certificate uploads accept PDF and images within the size limit", () => {
  assert.equal(isAllowedCertificate("application/pdf", 1200, "atest.pdf"), true);
  assert.equal(isAllowedCertificate("", 1200, "foto.jpg"), true);
  assert.equal(isAllowedCertificate("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", 1200, "tablica.xlsx"), false);
  assert.equal(isAllowedCertificate("application/pdf", 5 * 1024 * 1024, "veliki.pdf"), false);
});

test("RBAC lets staff log HACCP and blocks compliance mutations", () => {
  assert.equal(canLogHaccp("EMPLOYEE"), true);
  assert.equal(canManageHaccp("EMPLOYEE"), false);
  assert.equal(canExportHaccp("EMPLOYEE"), false);
  assert.equal(canManageHaccp("MANAGER"), true);
  assert.equal(canManageCompliance("EMPLOYEE"), false);
  assert.equal(canManageCompliance("MANAGER"), true);
  assert.equal(canManageCompliance("OWNER"), true);
  const complianceRoute = readFileSync(new URL("../app/api/compliance/route.ts", import.meta.url), "utf8");
  const complianceId = readFileSync(new URL("../app/api/compliance/[id]/route.ts", import.meta.url), "utf8");
  const renewRoute = readFileSync(new URL("../app/api/compliance/[id]/renew/route.ts", import.meta.url), "utf8");
  const haccpRoute = readFileSync(new URL("../app/api/haccp/route.ts", import.meta.url), "utf8");
  const haccpExport = readFileSync(new URL("../app/api/haccp/export/route.ts", import.meta.url), "utf8");
  const complianceExport = readFileSync(new URL("../app/api/compliance/export/route.ts", import.meta.url), "utf8");
  assert.match(complianceRoute, /Prijava je potrebna/);
  assert.match(complianceRoute, /canManageCompliance/);
  assert.match(complianceRoute, /isSameOrigin/);
  assert.match(complianceRoute, /isAllowedCertificate/);
  assert.match(complianceId, /canManageCompliance/);
  assert.match(renewRoute, /canManageCompliance/);
  assert.match(haccpRoute, /canManageHaccp/);
  assert.match(haccpRoute, /Nemate ovlast za brisanje HACCP unosa/);
  assert.match(haccpExport, /canExportHaccp/);
  assert.match(complianceExport, /canManageCompliance/);
  const originAt = complianceRoute.indexOf("isSameOrigin");
  const authAt = complianceRoute.indexOf("canManageCompliance");
  const uploadAt = complianceRoute.indexOf("uploadDocumentBytes");
  assert.equal(originAt > 0 && authAt > originAt && uploadAt > authAt, true);
});

test("xlsx builder writes a zip workbook that Excel can open", () => {
  const bytes = buildXlsx([{ name: "Temperature", rows: [["Uređaj", "°C"], ["Hladnjak", 3.5]] }]);
  assert.equal(bytes.subarray(0, 2).toString(), "PK");
  assert.equal(bytes.includes(Buffer.from("xl/workbook.xml")), true);
  const localName = Buffer.from("xl/worksheets/sheet1.xml");
  const nameAt = bytes.indexOf(localName);
  assert.equal(nameAt > 0, true);
});

test("HACCP and compliance migration stays additive and enables RLS", () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261219220000_haccp_compliance/migration.sql", import.meta.url), "utf8");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS "HaccpEquipment"/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS "ComplianceRecord"/);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
  assert.doesNotMatch(migration, /DROP TABLE/);
  const schema = readFileSync(new URL("../prisma/schema.prisma", import.meta.url), "utf8");
  assert.match(schema, /model HaccpTempLog/);
  assert.match(schema, /correctiveAction/);
  assert.match(schema, /model ComplianceRecord/);
});
