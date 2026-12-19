import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  canSeeWorkTimeEvidence,
  documentVisibleTo,
  documentWhere,
  type DocumentAccessActor,
} from "../lib/document-access.ts";
import {
  buildZipArchive,
  canDownloadEvidencijaZip,
  dedupeZipFileNames,
  EVIDENCIJA_ZIP_EMPTY_ERROR,
  evidencijaZipDownloadName,
  evidencijaZipEntryName,
  evidencijaZipEntryNames,
  listZipEntries,
  sanitizeEvidencijaZipFileName,
} from "../lib/evidencija-zip.ts";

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

test("evidencija ZIP filenames stay readable, xlsx-suffixed and unique", () => {
  assert.equal(sanitizeEvidencijaZipFileName("Ana Horvat.xlsx"), "Ana Horvat.xlsx");
  assert.equal(sanitizeEvidencijaZipFileName("folder/../tajna.xlsx"), "tajna.xlsx");
  assert.equal(sanitizeEvidencijaZipFileName("satnica"), "satnica.xlsx");
  assert.equal(sanitizeEvidencijaZipFileName("izvještaj.pdf"), "izvještaj.xlsx");
  assert.equal(sanitizeEvidencijaZipFileName("a<b>:c.xlsx"), "a_b__c.xlsx");
  assert.equal(
    evidencijaZipEntryName({ fileName: null, title: "Evidencija", user: { fullName: "Iva Kovač" } }),
    "Iva Kovač_Evidencija_rada.xlsx",
  );
  assert.deepEqual(
    dedupeZipFileNames(["Ana.xlsx", "Ana.xlsx", "ana.xlsx", "Marko.xlsx"]),
    ["Ana.xlsx", "Ana_2.xlsx", "ana_3.xlsx", "Marko.xlsx"],
  );
  assert.deepEqual(
    evidencijaZipEntryNames([
      { fileName: "evidencija.xlsx", title: "A", user: { fullName: "Ana" } },
      { fileName: "evidencija.xlsx", title: "B", user: { fullName: "Iva" } },
      { fileName: null, title: "C", user: { fullName: "Marko Marić" } },
    ]),
    ["evidencija.xlsx", "evidencija_2.xlsx", "Marko Marić_Evidencija_rada.xlsx"],
  );
  assert.equal(evidencijaZipDownloadName("2026-12-19"), "Evidencija_rada_svi_radnici_2026-12-19.zip");
  assert.equal(EVIDENCIJA_ZIP_EMPTY_ERROR, "Nema spremljenih Excel evidencija rada.");
});

test("evidencija ZIP archive is a valid PK zip with every workbook entry", () => {
  const first = Buffer.from("xlsx-one");
  const second = Buffer.from("xlsx-two");
  const zip = buildZipArchive([
    { name: "Ana_Evidencija_rada.xlsx", data: first },
    { name: "Iva_Evidencija_rada.xlsx", data: second },
  ]);
  assert.equal(zip.subarray(0, 4).toString("binary"), "PK\u0003\u0004");
  const entries = listZipEntries(zip);
  assert.deepEqual(entries.map((entry) => entry.name), [
    "Ana_Evidencija_rada.xlsx",
    "Iva_Evidencija_rada.xlsx",
  ]);
  assert.equal(entries[0]?.data.equals(first), true);
  assert.equal(entries[1]?.data.equals(second), true);
});

test("employees cannot download the EVIDENCIJA_RADA bulk ZIP", () => {
  const ownEvidence = {
    companyId: "co-1",
    userId: "emp-1",
    locationId: "loc-1",
    restrictedToOwnerManager: false,
    category: "EVIDENCIJA_RADA",
  };
  assert.equal(canDownloadEvidencijaZip("EMPLOYEE"), false);
  assert.equal(canSeeWorkTimeEvidence("EMPLOYEE"), false);
  assert.equal(canDownloadEvidencijaZip("OWNER"), true);
  assert.equal(canDownloadEvidencijaZip("MANAGER"), true);
  assert.equal(canDownloadEvidencijaZip("ADMIN"), true);
  assert.equal(documentVisibleTo(employee, ownEvidence), false);
  assert.equal(documentVisibleTo(owner, ownEvidence), true);
  assert.equal(documentWhere(employee, { category: "EVIDENCIJA_RADA" }).id, "___none___");
  const route = readFileSync(new URL("../app/api/documents/evidencija-zip/route.ts", import.meta.url), "utf8");
  const page = readFileSync(new URL("../app/documents/page.tsx", import.meta.url), "utf8");
  assert.match(route, /canDownloadEvidencijaZip/);
  assert.match(route, /status: 403/);
  assert.match(route, /status: 401/);
  assert.match(route, /Nema spremljenih Excel evidencija rada.|EVIDENCIJA_ZIP_EMPTY_ERROR/);
  assert.match(route, /application\/zip/);
  assert.match(page, /canDownloadEvidencijaZip/);
  assert.match(page, /Preuzmi sve Excel tablice \(\{evidencijaCount\}\)/);
  assert.match(page, /\/api\/documents\/evidencija-zip/);
});
