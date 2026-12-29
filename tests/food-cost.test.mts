import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { canImportItemSales, canManageFoodCost } from "../lib/permissions.ts";
import {
  aggregateItemSales,
  computeRecipeCost,
  excelSerialToIso,
  parseItemSalesImport,
  parsePurchaseLinesImport,
  rowsToItemSaleLines,
  rowsToPurchaseLines,
  vatRateFromGrossNet,
  buildSupplierPriceAlert,
  detectGenericArticle,
  looksGenericArticleName,
} from "../lib/food-cost-rules.ts";
import { readXlsxBestSheet } from "../lib/spreadsheet-read.ts";

test("RBAC lets managers open food cost; item sales import stays owner/admin", () => {
  assert.equal(canManageFoodCost("MANAGER"), true);
  assert.equal(canManageFoodCost("EMPLOYEE"), false);
  assert.equal(canImportItemSales("MANAGER"), false);
  assert.equal(canImportItemSales("OWNER"), true);
});

test("Excel serial dates and drink VAT with PNP derive correctly", () => {
  assert.equal(excelSerialToIso(46378), "2026-12-22");
  assert.equal(vatRateFromGrossNet(12, 10.61946903, "H (HRANA IZLAZ 13%)", "TORTILJA"), 13);
  assert.equal(vatRateFromGrossNet(4, 3.125, "P (PIĆE IZLAZ)", "HEINEKEN"), 25);
});

test("item sales aggregate by day, lokal, article and payment and ignore receipt totals", () => {
  const parsed = parseItemSalesImport({
    sourceRef: "2026-12",
    rows: [
      {
        Lokal: "ZAP Gripe",
        "Knjigovodstveni datum": "46378",
        "Način plaćanja": "Wolt",
        Šifra: "401",
        Artikl: "PULLED CHICKEN TORTILJA",
        "Prodajna grupa": "Street food",
        "Oznaka porezne grupe": "H (HRANA IZLAZ 13%)",
        Količina: "1",
        "Ukupno neto": "10.61946903",
        Ukupno: "12.00",
        PDV: "1.44",
        "Ukupno račun": "12.50",
      },
      {
        lokal: "ZAP Gripe",
        date: "2026-12-22",
        paymentType: "Wolt",
        articleCode: "401",
        articleName: "PULLED CHICKEN TORTILJA",
        quantity: 2,
        netAmount: 21.23893806,
        grossAmount: 24,
      },
    ],
  });
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.rows.length, 1);
    assert.equal(parsed.rows[0]?.quantity, 3);
    assert.equal(parsed.rows[0]?.netAmount, 31.86);
    assert.equal(parsed.rows[0]?.grossAmount, 36);
    assert.equal(parsed.rows[0]?.paymentType, "wolt");
    assert.equal(parsed.rows[0]?.vatRatePct, 13);
  }
});

test("Remaris receipt sheet rows parse without summing PDV", () => {
  const rows = [
    ["Lokal", "Knjigovodstveni datum", "Način plaćanja", "PDV", "PNP", "Ukupno račun", "Oznaka porezne grupe", "Šifra", "Artikl", "Prodajna grupa", "Količina", "Cijena s popustom", "Ukupno neto", "Ukupno"],
    ["ZAP Kitchen & Bar", "46378", "Gotovina", "3.51", "0.12", "27.00", "H (HRANA IZLAZ 13%)", "150", "PEČENO POVRĆE", "Glavna jela", "1.00", "4.00", "3.53982301", "4.00"],
  ];
  const parsed = rowsToItemSaleLines(rows, { source: "REMARIS_XLSX", sourceRef: "test" });
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    const aggregated = aggregateItemSales(parsed.lines);
    assert.equal(aggregated[0]?.netAmount, 3.54);
    assert.equal(aggregated[0]?.objectName, "ZAP Kitchen & Bar");
  }
});

test("purchase line import keeps document line index and net prices", () => {
  const rows = [
    ["Skladište", "Datum temelja", "Oznaka temelja", "OIB dobavljača", "Dobavljač", "Artikl", "Nabavna cijena", "Količina", "Iznos rabata", "Ukupno"],
    ["Glavno", "46035", "D- R-1656/0010200/23", "00278260010", "TOMMY d.o.o.", "povrće kg", "2.37", "1.8480", "0", "4.38"],
    ["Glavno", "46035", "D- R-1656/0010200/23", "00278260010", "TOMMY d.o.o.", "povrće kg", "2.37", "1.6660", "0", "3.95"],
  ];
  const parsed = rowsToPurchaseLines(rows);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.lines.length, 2);
    assert.equal(parsed.lines[0]?.lineIndex, 0);
    assert.equal(parsed.lines[1]?.lineIndex, 1);
    assert.equal(parsed.lines[0]?.documentDate, "2026-01-13");
    assert.equal(parsed.lines[0]?.unitPriceNet, 2.3701);
  }
  const json = parsePurchaseLinesImport({
    rows: [{ warehouse: "Glavno", documentDate: "2026-01-13", documentNumber: "D-1", supplierName: "Metro", articleName: "sir kg", unitPriceNet: 8.5, quantity: 2, lineTotalNet: 17 }],
  });
  assert.equal(json.ok, true);
});

test("recipe portion cost uses net ingredient prices, waste and VAT conversion", () => {
  const recipes = new Map([
    ["dish", {
      id: "dish",
      name: "Tortilja",
      kind: "DISH" as const,
      yieldQty: 1,
      wastePct: 10,
      vatRatePct: 13,
      sellingPriceGross: 12,
      sellingPriceNet: null,
      targetFoodCostPct: 30,
      lines: [{ ingredientId: "chicken", subRecipeId: null, quantity: 0.2, wastePct: null }],
    }],
  ]);
  const ingredients = new Map([
    ["chicken", { id: "chicken", name: "Piletina", unit: "kg", groupName: "Meso", currentNetPrice: 8 }],
  ]);
  const cost = computeRecipeCost("dish", recipes, ingredients, 30);
  assert.equal(cost.portionCost, 1.76);
  assert.equal(cost.sellingPriceNet, 10.6195);
  assert.equal(cost.overTarget, false);
});

test("generic category names and high price dispersion are detected", () => {
  assert.equal(looksGenericArticleName("povrće kg"), true);
  assert.equal(looksGenericArticleName("začini kg"), true);
  assert.equal(looksGenericArticleName("Heineken 0.33l kom"), false);
  assert.equal(detectGenericArticle({ name: "Jamnica 0.50l kom", prices: [0.5, 0.51, 0.49, 0.5, 0.52] }), false);
  assert.equal(detectGenericArticle({ name: "Poseban artikl", prices: [1, 2, 8, 20, 40, 3] }), true);
  assert.equal(detectGenericArticle({ name: "povrće kg", prices: [2, 2.1], genericLocked: true, genericArticle: false }), false);
});

test("price alerts use 90-day median, ignore outliers, and rank by euro impact", () => {
  const alert = buildSupplierPriceAlert([
    { date: "2026-09-01", price: 10, quantity: 2 },
    { date: "2026-09-10", price: 10.2, quantity: 2 },
    { date: "2026-09-20", price: 9.8, quantity: 2 },
    { date: "2026-10-01", price: 10.1, quantity: 2 },
    { date: "2026-10-15", price: 80, quantity: 1 },
    { date: "2026-11-01", price: 10, quantity: 2 },
    { date: "2026-12-01", price: 12, quantity: 5 },
  ], 5);
  assert.ok(alert);
  assert.equal(alert?.previous, 10.05);
  assert.equal(alert?.current, 12);
  assert.ok((alert?.changePct ?? 0) > 5);
  assert.ok((alert?.impactEur ?? 0) > 0);
});

test("manual SQL and nav labels exist for phase 1 food cost", () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261229180000_phase1_food_cost/migration.sql", import.meta.url));
  const sql = readFileSync(new URL("../prisma/manual/20261229180000_phase1_food_cost.sql", import.meta.url), "utf8");
  const shell = readFileSync(new URL("../components/AppShell.tsx", import.meta.url), "utf8");
  const checksum = createHash("sha256").update(migration).digest("hex");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "FoodIngredient"/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "RemarisArticle"/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "RemarisItemSale"/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "PurchaseLine"/);
  assert.match(sql, /companyId_date_objectName_articleCode_paymentType/);
  assert.match(sql, new RegExp(checksum));
  assert.match(shell, /Recepture/);
  assert.match(shell, /\/food-cost/);
  assert.match(shell, /Cijene dobavljača/);
  const genericMigration = readFileSync(new URL("../prisma/migrations/20261229190000_generic_article_alerts/migration.sql", import.meta.url));
  const genericSql = readFileSync(new URL("../prisma/manual/20261229190000_generic_article_alerts.sql", import.meta.url), "utf8");
  const genericChecksum = createHash("sha256").update(genericMigration).digest("hex");
  assert.match(genericSql, /genericArticle/);
  assert.match(genericSql, /genericLocked/);
  assert.match(genericSql, new RegExp(genericChecksum));
});

test("sample Remaris workbooks expose the data sheets when present", () => {
  try {
    const sales = readFileSync("/home/ubuntu/.cursor/projects/agent-repos-gastro-manager-pro/uploads/remaris_stavke_racuna_test_22-28.12.2026_bc6e.xlsx");
    const rows = readXlsxBestSheet(sales, ["Podaci o stavkama računa"], ["lokal", "artikl"]);
    assert.equal(rows[0]?.includes("Ukupno neto"), true);
    assert.ok(rows.length > 2000);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
});
