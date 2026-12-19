import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { defaultRestrictedToOwnerManager } from "../lib/document-access.ts";
import { LOGIN_FAILED_MESSAGE, loginIdentifierIsEmail, normalizeLoginIdentifier } from "../lib/login-id.ts";
import { canManageInventory, canManageWolt } from "../lib/permissions.ts";
import { employeeCanEditReceipt, employeeCanSeeReceipt } from "../lib/primke-rules.ts";

test("login identifiers stay generic and never depend on a public roster", () => {
  assert.equal(normalizeLoginIdentifier("  Ana   Horvat "), "Ana Horvat");
  assert.equal(loginIdentifierIsEmail("ana@tvrtka.hr"), true);
  assert.equal(loginIdentifierIsEmail("Ana Horvat"), false);
  assert.equal(LOGIN_FAILED_MESSAGE.includes("PIN"), true);
  const loginPage = readFileSync(new URL("../app/login/page.tsx", import.meta.url), "utf8");
  const loginForm = readFileSync(new URL("../app/login/LoginForm.tsx", import.meta.url), "utf8");
  const pinRoute = readFileSync(new URL("../app/api/auth/pin/route.ts", import.meta.url), "utf8");
  assert.doesNotMatch(loginPage, /prisma\.user\.findMany/);
  assert.doesNotMatch(loginPage, /ROLE_LABELS/);
  assert.doesNotMatch(loginForm, /employees/);
  assert.doesNotMatch(loginForm, /roleLabel/);
  assert.match(loginForm, /E-mail ili ime i prezime/);
  assert.match(pinRoute, /LOGIN_FAILED_MESSAGE/);
  assert.match(pinRoute, /dummyPinHash/);
  assert.match(pinRoute, /PIN_LOCKOUT_MS/);
});

test("business documents default to owner and manager visibility", () => {
  assert.equal(defaultRestrictedToOwnerManager({ category: "UGOVOR_NAJAM" }), true);
  assert.equal(defaultRestrictedToOwnerManager({ category: "RACUN_DOBAVLJAC", userId: "" }), true);
  assert.equal(defaultRestrictedToOwnerManager({ category: "REZIJE" }), true);
  assert.equal(defaultRestrictedToOwnerManager({ category: "INSPECTION" }), true);
  assert.equal(defaultRestrictedToOwnerManager({ category: "EVIDENCIJA_RADA", userId: "emp-1" }), true);
  assert.equal(defaultRestrictedToOwnerManager({ category: "OSTALO" }), true);
  assert.equal(defaultRestrictedToOwnerManager({ category: "SANITARNA", userId: "emp-1" }), false);
  assert.equal(defaultRestrictedToOwnerManager({ category: "UGOVOR_RAD", userId: "emp-1" }), false);
  const uploadRoute = readFileSync(new URL("../app/api/documents/route.ts", import.meta.url), "utf8");
  const originAt = uploadRoute.indexOf("isSameOrigin");
  const authAt = uploadRoute.indexOf("canManageEmployees");
  const uploadAt = uploadRoute.indexOf("uploadDocumentBytes");
  assert.equal(originAt > 0 && authAt > originAt && uploadAt > authAt, true);
});

test("employees cannot open another worker's draft or rejected primka", () => {
  assert.equal(employeeCanSeeReceipt("ana", { createdById: "ana", status: "DRAFT" }), true);
  assert.equal(employeeCanSeeReceipt("ana", { createdById: "ivo", status: "DRAFT" }), false);
  assert.equal(employeeCanSeeReceipt("ana", { createdById: "ivo", status: "REJECTED" }), false);
  assert.equal(employeeCanSeeReceipt("ana", { createdById: "ivo", status: "PENDING_APPROVAL" }), true);
  assert.equal(employeeCanEditReceipt("ana", { createdById: "ivo", status: "DRAFT" }), false);
  assert.equal(employeeCanEditReceipt("ana", { createdById: "ana", status: "DRAFT" }), true);
});

test("inventory export, Wolt reads and CSP stay behind the new guards", () => {
  assert.equal(canManageInventory("EMPLOYEE"), false);
  assert.equal(canManageWolt("EMPLOYEE"), false);
  const inventoryExport = readFileSync(new URL("../app/api/inventory/export/route.ts", import.meta.url), "utf8");
  const woltPage = readFileSync(new URL("../app/wolt/page.tsx", import.meta.url), "utf8");
  const woltLib = readFileSync(new URL("../lib/wolt.ts", import.meta.url), "utf8");
  const hoursLib = readFileSync(new URL("../lib/hours.ts", import.meta.url), "utf8");
  const staff = readFileSync(new URL("../lib/staff.ts", import.meta.url), "utf8");
  const nextConfig = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  const ops = readFileSync(new URL("../lib/ops.ts", import.meta.url), "utf8");
  assert.match(inventoryExport, /canManageInventory/);
  assert.match(woltPage, /canManageWolt/);
  assert.match(woltLib, /assertReader/);
  assert.match(hoursLib, /attendanceRecordWhere/);
  assert.match(staff, /pinHash/);
  assert.match(staff, /session\.deleteMany/);
  assert.match(nextConfig, /Content-Security-Policy/);
  assert.match(ops, /locationGuard\(actor, existing\.locationId\)/);
  assert.match(ops, /HISTORICAL_HOURS_MESSAGE/);
});
