import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  canSeeRestrictedDocuments,
  canSetRestrictedDocuments,
  documentVisibleTo,
  documentWhere,
  employeeDocumentWhere,
  safeDocumentReturnTo,
  splitEmployeeDocuments,
  type DocumentAccessActor,
} from "../lib/document-access.ts";
import {
  DOCUMENT_LABELS,
  DOCUMENT_TYPE_ERROR,
  isAllowedDocument,
  resolvedDocumentMime,
  restrictedFlagFromForm,
  XLSX_MIME,
} from "../lib/ops-rules.ts";

const employee: DocumentAccessActor = {
  id: "emp-1",
  role: "EMPLOYEE",
  companyId: "co-1",
  locationIds: ["loc-1"],
  managesAllLocations: false,
};

const owner: DocumentAccessActor = {
  id: "own-1",
  role: "OWNER",
  companyId: "co-1",
  locationIds: ["loc-1"],
  managesAllLocations: true,
};

const manager: DocumentAccessActor = {
  id: "mgr-1",
  role: "MANAGER",
  companyId: "co-1",
  locationIds: ["loc-1"],
  managesAllLocations: false,
};

const restrictedOwn = {
  companyId: "co-1",
  userId: "emp-1",
  locationId: "loc-1",
  restrictedToOwnerManager: true,
  category: "UGOVOR_RAD",
};

test("xlsx uploads are accepted and invalid types stay rejected", () => {
  assert.equal(isAllowedDocument(XLSX_MIME, 1200, "evidencija.xlsx"), true);
  assert.equal(isAllowedDocument("application/octet-stream", 1200, "Evidencija.XLSX"), true);
  assert.equal(isAllowedDocument("", 1200, "sati.xlsx"), true);
  assert.equal(resolvedDocumentMime("application/octet-stream", "sati.xlsx"), XLSX_MIME);
  assert.equal(resolvedDocumentMime("", "sati.xlsx"), XLSX_MIME);
  assert.equal(isAllowedDocument("application/pdf", 1000), true);
  assert.equal(isAllowedDocument("text/plain", 1000, "notes.txt"), false);
  assert.equal(isAllowedDocument("application/vnd.ms-excel", 1000, "stari.xls"), false);
  assert.equal(isAllowedDocument("application/octet-stream", 1000, "stari.xls"), false);
  assert.equal(isAllowedDocument(XLSX_MIME, 5 * 1024 * 1024, "prevelik.xlsx"), false);
  assert.equal(DOCUMENT_TYPE_ERROR, "Dozvoljeni su PDF, XLSX, JPG, PNG i WEBP do 4 MB.");
  assert.equal(DOCUMENT_LABELS.EVIDENCIJA_RADA, "Evidencija radnog vremena");
  assert.equal(restrictedFlagFromForm(["0", "1"]), true);
  assert.equal(restrictedFlagFromForm(["0"]), false);
});

test("employees cannot list or download restricted documents even when they are the subject", () => {
  const employeeWhere = documentWhere(employee, {});
  assert.equal(employeeWhere.restrictedToOwnerManager, false);
  assert.deepEqual(employeeWhere.category, { not: "EVIDENCIJA_RADA" });
  assert.deepEqual(employeeWhere.OR, [
    { userId: "emp-1" },
    { userId: null, locationId: { in: ["loc-1"] } },
  ]);
  assert.equal(canSeeRestrictedDocuments("EMPLOYEE"), false);
  assert.equal(documentVisibleTo(employee, restrictedOwn), false);
  assert.equal(documentVisibleTo(employee, { ...restrictedOwn, restrictedToOwnerManager: false }), true);
});

test("employees cannot see EVIDENCIJA_RADA even when they are the subject and the row is unrestricted", () => {
  const ownEvidence = {
    companyId: "co-1",
    userId: "emp-1",
    locationId: "loc-1",
    restrictedToOwnerManager: false,
    category: "EVIDENCIJA_RADA",
  };
  const otherContract = {
    companyId: "co-1",
    userId: "emp-2",
    locationId: "loc-1",
    restrictedToOwnerManager: false,
    category: "UGOVOR_RAD",
  };
  assert.equal(documentVisibleTo(employee, ownEvidence), false);
  assert.equal(documentVisibleTo(employee, otherContract), false);
  assert.equal(documentVisibleTo(employee, { ...ownEvidence, category: "PERSONAL" }), true);
  assert.equal(documentVisibleTo(owner, ownEvidence), true);
  assert.equal(documentVisibleTo(manager, ownEvidence), true);
  assert.equal(documentWhere(employee, { category: "EVIDENCIJA_RADA" }).id, "___none___");
  assert.equal(documentWhere(owner, { category: "EVIDENCIJA_RADA" }).category, "EVIDENCIJA_RADA");
});

test("owners and managers can list and download restricted documents", () => {
  const ownerWhere = documentWhere(owner, {});
  const managerWhere = documentWhere(manager, {});
  assert.equal(ownerWhere.restrictedToOwnerManager, undefined);
  assert.equal(managerWhere.restrictedToOwnerManager, undefined);
  assert.equal(canSeeRestrictedDocuments("OWNER"), true);
  assert.equal(canSeeRestrictedDocuments("MANAGER"), true);
  assert.equal(documentVisibleTo(owner, restrictedOwn), true);
  assert.equal(documentVisibleTo(manager, restrictedOwn), true);
});

const admin: DocumentAccessActor = {
  id: "adm-1",
  role: "ADMIN",
  companyId: "co-1",
  locationIds: ["loc-1"],
  managesAllLocations: true,
};

test("employee profile lists only that worker's documents and keeps restricted rows hidden from employees", () => {
  const ownerWhere = employeeDocumentWhere(owner, "emp-1");
  const managerWhere = employeeDocumentWhere(manager, "emp-1");
  const adminWhere = employeeDocumentWhere(admin, "emp-1");
  const employeeWhere = employeeDocumentWhere(employee, "emp-1");
  assert.equal(ownerWhere.userId, "emp-1");
  assert.equal(managerWhere.userId, "emp-1");
  assert.equal(adminWhere.userId, "emp-1");
  assert.equal(employeeWhere.userId, "emp-1");
  assert.equal(ownerWhere.restrictedToOwnerManager, undefined);
  assert.equal(managerWhere.restrictedToOwnerManager, undefined);
  assert.equal(adminWhere.restrictedToOwnerManager, undefined);
  assert.equal(employeeWhere.restrictedToOwnerManager, false);
  assert.deepEqual(employeeWhere.category, { not: "EVIDENCIJA_RADA" });
  assert.equal(canSeeRestrictedDocuments("ADMIN"), true);
  assert.equal(canSetRestrictedDocuments("OWNER"), true);
  assert.equal(canSetRestrictedDocuments("MANAGER"), true);
  assert.equal(canSetRestrictedDocuments("EMPLOYEE"), false);
  assert.equal(documentVisibleTo(admin, restrictedOwn), true);
  assert.equal(documentVisibleTo(employee, restrictedOwn), false);
  assert.equal(documentVisibleTo(employee, { ...restrictedOwn, userId: "emp-1", restrictedToOwnerManager: true }), false);
});

test("employee profile groups sanitary cards, work-time Excel files and every other linked document", () => {
  const grouped = splitEmployeeDocuments([
    { id: "1", category: "SANITARNA", userId: "emp-1" },
    { id: "2", category: "SANITARY", userId: "emp-1" },
    { id: "3", category: "EVIDENCIJA_RADA", userId: "emp-1" },
    { id: "4", category: "UGOVOR_RAD", userId: "emp-1" },
    { id: "5", category: "CONTRACT_ANNEX", userId: "emp-1" },
    { id: "6", category: "WORK_PERMIT", userId: "emp-1" },
    { id: "7", category: "PERSONAL", userId: "emp-1" },
  ]);
  assert.deepEqual(grouped.sanitary.map((document) => document.id), ["1", "2"]);
  assert.deepEqual(grouped.evidencija.map((document) => document.id), ["3"]);
  assert.deepEqual(grouped.other.map((document) => document.id), ["4", "5", "6", "7"]);
});

test("document upload returnTo only accepts employee and document paths", () => {
  assert.equal(safeDocumentReturnTo("/employees/emp-1"), "/employees/emp-1");
  assert.equal(safeDocumentReturnTo("/employees/emp-1/"), "/employees/emp-1");
  assert.equal(safeDocumentReturnTo("/documents"), "/documents");
  assert.equal(safeDocumentReturnTo("/documents/doc-9"), "/documents/doc-9");
  assert.equal(safeDocumentReturnTo(" /documents/doc-9 "), "/documents/doc-9");
  assert.equal(safeDocumentReturnTo("/employees"), null);
  assert.equal(safeDocumentReturnTo("/finance"), null);
  assert.equal(safeDocumentReturnTo("/login"), null);
  assert.equal(safeDocumentReturnTo("https://evil.example/employees/emp-1"), null);
  assert.equal(safeDocumentReturnTo("//evil.example"), null);
  assert.equal(safeDocumentReturnTo("/employees/../login"), null);
  assert.equal(safeDocumentReturnTo("/documents/../../etc/passwd"), null);
  assert.equal(safeDocumentReturnTo("/employees/emp-1?next=https://evil.example"), null);
  assert.equal(safeDocumentReturnTo("/employees/%2e%2e/login"), null);
  assert.equal(safeDocumentReturnTo("/documents-evil"), null);
  assert.equal(safeDocumentReturnTo(""), null);
  assert.equal(safeDocumentReturnTo(null), null);
});

test("employee profile and document upload wire the new archive sections and safe return path", () => {
  const profile = readFileSync(new URL("../app/employees/[id]/page.tsx", import.meta.url), "utf8");
  const documentsUi = readFileSync(new URL("../app/employees/EmployeeDocuments.tsx", import.meta.url), "utf8");
  const uploadForm = readFileSync(new URL("../app/employees/EmployeeDocumentForm.tsx", import.meta.url), "utf8");
  const uploadRoute = readFileSync(new URL("../app/api/documents/route.ts", import.meta.url), "utf8");
  assert.match(profile, /listEmployeeDocuments/);
  assert.match(profile, /splitEmployeeDocuments/);
  assert.match(profile, /Sanitarna iskaznica|SanitaryForm/);
  assert.match(documentsUi, /Dokumenti radnika/);
  assert.match(documentsUi, /Evidencija radnog vremena \(Excel\)/);
  assert.match(documentsUi, /Svi ostali dokumenti radnika/);
  assert.match(documentsUi, /\/api\/documents\/\$\{document\.id\}/);
  assert.match(documentsUi, /\/documents\/\$\{document\.id\}/);
  assert.match(documentsUi, /RESTRICTED_DOCUMENT_LABEL/);
  assert.match(uploadForm, /Brzo učitavanje dokumenta za ovog radnika/);
  assert.match(uploadForm, /name="returnTo"/);
  assert.match(uploadForm, /name="userId"/);
  assert.match(uploadForm, /canRestrict/);
  assert.match(uploadRoute, /safeDocumentReturnTo/);
});

test("manual SQL for employee OIB is idempotent, schema-only and records the Prisma migration", () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261219160000_user_oib_employee_docs/migration.sql", import.meta.url));
  const manual = readFileSync(new URL("../prisma/manual/20261219160000_user_oib_employee_docs.sql", import.meta.url), "utf8");
  const checksum = createHash("sha256").update(migration).digest("hex");
  assert.match(manual, new RegExp(checksum));
  assert.match(manual, /ADD COLUMN IF NOT EXISTS "oib" TEXT/);
  assert.match(manual, /20261219160000_user_oib_employee_docs/);
  assert.doesNotMatch(manual, /UPDATE "User"/i);
  assert.doesNotMatch(manual, /INSERT INTO "User"/i);
  assert.doesNotMatch(manual, /'\d{11}'/);
});

test("manual SQL for restricted documents is idempotent and records the Prisma migration", () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261219133000_documents_xlsx_restricted/migration.sql", import.meta.url));
  const manual = readFileSync(new URL("../prisma/manual/20261219133000_documents_xlsx_restricted.sql", import.meta.url), "utf8");
  const checksum = createHash("sha256").update(migration).digest("hex");
  assert.match(manual, new RegExp(checksum));
  assert.match(manual, /ADD COLUMN IF NOT EXISTS "restrictedToOwnerManager" BOOLEAN NOT NULL DEFAULT false/);
  assert.match(manual, /ADD VALUE IF NOT EXISTS 'EVIDENCIJA_RADA'/);
  assert.match(manual, /20261219133000_documents_xlsx_restricted/);
  assert.doesNotMatch(manual, /UPDATE "Document"/i);
  assert.doesNotMatch(manual, /INSERT INTO "Document"/i);
});
