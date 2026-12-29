import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { canManageSupplierSpending } from "../lib/permissions.ts";
import { readCsvRows, readSpreadsheetRows, readXlsxRows } from "../lib/spreadsheet-read.ts";
import {
  buildSourceRef,
  completeAmounts,
  deltaPct,
  normalizeEntry,
  parseSpendDate,
  parseSpendMoney,
  rowsToSpendEntries,
  sharePct,
} from "../lib/supplier-spending-rules.ts";
import { buildXlsx } from "../lib/xlsx.ts";

test("RBAC lets owners, admins and managers open supplier spending", () => {
  assert.equal(canManageSupplierSpending("OWNER"), true);
  assert.equal(canManageSupplierSpending("ADMIN"), true);
  assert.equal(canManageSupplierSpending("MANAGER"), true);
  assert.equal(canManageSupplierSpending("EMPLOYEE"), false);
});

test("money, dates and deterministic source refs parse Remaris values", () => {
  assert.equal(parseSpendMoney("1.234,50"), 1234.5);
  assert.equal(parseSpendMoney("12,3"), 12.3);
  assert.equal(parseSpendDate("21.12.2026."), "2026-12-21");
  assert.equal(parseSpendDate("2026-12-21"), "2026-12-21");
  const amounts = completeAmounts({ grossAmount: 125, netAmount: 100 });
  assert.equal(amounts.vatAmount, 25);
  const ukupno = normalizeEntry({
    supplierName: "Metro",
    entryDate: "2.12.2026",
    documentNumber: "PR-1",
    grossAmount: 125,
  });
  assert.equal("error" in ukupno, false);
  if (!("error" in ukupno)) {
    assert.equal(ukupno.netAmount, 125);
    assert.equal(ukupno.vatAmount, 0);
    assert.equal(ukupno.grossAmount, 125);
    assert.equal(ukupno.vatSplitKnown, false);
    assert.equal(ukupno.sourceRef, "metro|pr-1|2026-12-02|125.00");
  }
  const withVat = normalizeEntry({
    supplierName: "Metro",
    entryDate: "2.12.2026",
    documentNumber: "PR-1",
    netAmount: 125,
    vatAmount: 16.25,
  });
  assert.equal("error" in withVat, false);
  if (!("error" in withVat)) {
    assert.equal(withVat.grossAmount, 141.25);
    assert.equal(withVat.vatSplitKnown, true);
    assert.equal(withVat.sourceRef, "metro|pr-1|2026-12-02|125.00");
  }
});

test("month totals compute share and previous-month change", () => {
  assert.equal(sharePct(25, 100), 25);
  assert.equal(deltaPct(120, 100), 20);
  assert.equal(deltaPct(80, 100), -20);
  assert.equal(deltaPct(10, 0), null);
});

test("CSV and XLSX Remaris exports map Croatian headers", () => {
  const csv = "Dobavljač;Datum;Broj dokumenta;Neto;PDV;Bruto\nMetro;21.12.2026;PR-9;80,00;20,00;100,00\n";
  const csvRows = readCsvRows(csv);
  const csvParsed = rowsToSpendEntries(csvRows);
  assert.equal(csvParsed.entries.length, 1);
  assert.equal(csvParsed.entries[0]?.supplierName, "Metro");
  assert.equal(csvParsed.entries[0]?.grossAmount, 100);

  const xlsx = buildXlsx([{
    name: "Potrosnja",
    rows: [
      ["Dobavljač", "Datum", "Broj dokumenta", "Tip", "Skladište", "Neto (€)", "PDV (€)", "Bruto (€)"],
      ["Pivovara", "2026-12-03", "R-12", "RACUN", "Piće", 40, 10, 50],
    ],
  }]);
  const xlsxRows = readXlsxRows(xlsx);
  const xlsxParsed = rowsToSpendEntries(xlsxRows);
  assert.equal(xlsxParsed.entries[0]?.documentNumber, "R-12");
  assert.equal(xlsxParsed.entries[0]?.grossAmount, 50);
  const roundTrip = readSpreadsheetRows(xlsx, "remaris.xlsx");
  assert.equal(roundTrip[1]?.[0], "Pivovara");
});

test("Ulazi po brojevima headers map Primka, Temelj and Ukupno without VAT split", () => {
  const csv = "Primka;Datum;Dobavljač;Temelj;Način plaćanja;Rabat;Ukupno\nPR-22;03.12.2026;Metro;Narudžba 8;Virman;0;125,50\n";
  const parsed = rowsToSpendEntries(readCsvRows(csv));
  assert.equal(parsed.entries.length, 1);
  assert.equal(parsed.entries[0]?.documentNumber, "PR-22");
  assert.equal(parsed.entries[0]?.entryDate, "03.12.2026");
  assert.equal(parsed.entries[0]?.grossAmount, 125.5);
  assert.match(String(parsed.entries[0]?.notes ?? ""), /Narudžba 8/);
  const row = normalizeEntry(parsed.entries[0]!, "2026-12-01");
  assert.equal("error" in row, false);
  if (!("error" in row)) {
    assert.equal(row.entryDate, "2026-12-03");
    assert.equal(row.vatAmount, 0);
    assert.equal(row.netAmount, 125.5);
    assert.equal(row.grossAmount, 125.5);
    assert.equal(row.vatSplitKnown, false);
  }
  const withVat = normalizeEntry({
    supplierName: "Metro",
    entryDate: "2026-12-03",
    documentNumber: "PR-22",
    grossAmount: 125.5,
    netAmount: 100.4,
    vatAmount: 25.1,
  });
  assert.equal("error" in withVat, false);
  if (!("error" in withVat)) {
    assert.equal(withVat.vatSplitKnown, true);
    assert.equal(withVat.netAmount, 100.4);
    assert.equal(withVat.vatAmount, 25.1);
  }
});

test("manual supplier spending SQL matches the migration checksum and stays additive", () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261221140000_remaris_supplier_spend/migration.sql", import.meta.url));
  const manual = readFileSync(new URL("../prisma/manual/20261221140000_remaris_supplier_spend.sql", import.meta.url), "utf8");
  const checksum = createHash("sha256").update(migration).digest("hex");
  assert.match(manual, /CREATE TABLE IF NOT EXISTS "RemarisSupplierSpend"/);
  assert.match(manual, /ENABLE ROW LEVEL SECURITY/);
  assert.match(manual, new RegExp(checksum));
  assert.match(manual, /20261221140000_remaris_supplier_spend/);
});
