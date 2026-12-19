import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  canSeeRestrictedDocuments,
  documentVisibleTo,
  documentWhere,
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
  assert.deepEqual(employeeWhere.OR, [
    { userId: "emp-1" },
    { userId: null, locationId: { in: ["loc-1"] } },
  ]);
  assert.equal(canSeeRestrictedDocuments("EMPLOYEE"), false);
  assert.equal(documentVisibleTo(employee, restrictedOwn), false);
  assert.equal(documentVisibleTo(employee, { ...restrictedOwn, restrictedToOwnerManager: false }), true);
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
