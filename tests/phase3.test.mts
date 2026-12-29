import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { canClockAid, canImportEInvoice, canManagePhase3 } from "../lib/permissions.ts";
import {
  EU_ALLERGENS,
  classifyMenuEngineering,
  deriveRecipeAllergens,
  lastCompletedIsoWeek,
} from "../lib/phase3-rules.ts";
import { parseUblInvoice } from "../lib/ubl-invoice.ts";
import type { RecipeCostInput } from "../lib/food-cost-rules.ts";

const SAMPLE_OIB = "69435151530";

const SAMPLE_INVOICE = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:ID>RAC-2026-001</cbc:ID>
  <cbc:IssueDate>2026-12-22</cbc:IssueDate>
  <cbc:DueDate>2026-12-29</cbc:DueDate>
  <cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cbc:EndpointID schemeID="9934">${SAMPLE_OIB}</cbc:EndpointID>
      <cac:PartyName><cbc:Name>Dobavljac j.d.o.o.</cbc:Name></cac:PartyName>
      <cac:PartyTaxScheme><cbc:CompanyID>HR${SAMPLE_OIB}</cbc:CompanyID></cac:PartyTaxScheme>
      <cac:PartyLegalEntity><cbc:RegistrationName>Dobavljac j.d.o.o.</cbc:RegistrationName></cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:TaxTotal>
    <cbc:TaxAmount>1.30</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount>10.00</cbc:TaxableAmount>
      <cbc:TaxAmount>1.30</cbc:TaxAmount>
      <cac:TaxCategory><cbc:Percent>13</cbc:Percent></cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount>10.00</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount>10.00</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount>11.30</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount>11.30</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
  <cac:InvoiceLine>
    <cbc:ID>1</cbc:ID>
    <cbc:InvoicedQuantity>2</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount>10.00</cbc:LineExtensionAmount>
    <cac:Item>
      <cbc:Name>Piletina kg</cbc:Name>
      <cac:ClassifiedTaxCategory><cbc:Percent>13</cbc:Percent></cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price><cbc:PriceAmount>5.00</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>
</Invoice>`;

test("RBAC lets managers open phase 3 modules and clock aid stays optional for staff", () => {
  assert.equal(canManagePhase3("MANAGER"), true);
  assert.equal(canManagePhase3("EMPLOYEE"), false);
  assert.equal(canImportEInvoice("MANAGER"), true);
  assert.equal(canClockAid("EMPLOYEE"), true);
});

test("menu engineering splits dishes into classic quadrants by quantity and contribution margin", () => {
  const items = classifyMenuEngineering([
    { recipeId: "a", name: "Tortilja", brandId: null, brandName: "Zajedničko", quantity: 40, salesNet: 400, portionCost: 3, sellingPriceNet: 10, contributionMargin: 7 },
    { recipeId: "b", name: "Juha", brandId: null, brandName: "Zajedničko", quantity: 30, salesNet: 150, portionCost: 3, sellingPriceNet: 5, contributionMargin: 2 },
    { recipeId: "c", name: "Tatar", brandId: null, brandName: "Zajedničko", quantity: 4, salesNet: 80, portionCost: 4, sellingPriceNet: 20, contributionMargin: 16 },
    { recipeId: "d", name: "Prilog", brandId: null, brandName: "Zajedničko", quantity: 2, salesNet: 8, portionCost: 3, sellingPriceNet: 4, contributionMargin: 1 },
  ]);
  assert.equal(items.find((row) => row.recipeId === "a")?.quadrant, "STAR");
  assert.equal(items.find((row) => row.recipeId === "b")?.quadrant, "PLOWHORSE");
  assert.equal(items.find((row) => row.recipeId === "c")?.quadrant, "PUZZLE");
  assert.equal(items.find((row) => row.recipeId === "d")?.quadrant, "DOG");
  assert.equal(items.find((row) => row.recipeId === "a")?.contributionMargin, 7);
});

test("recipe allergens inherit EU 1169/2011 codes through sub-recipes", () => {
  const recipes = new Map<string, RecipeCostInput>([
    ["sauce", { id: "sauce", name: "Umak", kind: "SUBRECIPE", yieldQty: 1, wastePct: 0, vatRatePct: 13, sellingPriceGross: null, sellingPriceNet: null, targetFoodCostPct: null, lines: [{ ingredientId: "milk", subRecipeId: null, quantity: 1, wastePct: null }] }],
    ["dish", { id: "dish", name: "Njoki", kind: "DISH", yieldQty: 1, wastePct: 0, vatRatePct: 13, sellingPriceGross: 12, sellingPriceNet: 10.6195, targetFoodCostPct: null, lines: [
      { ingredientId: "flour", subRecipeId: null, quantity: 0.2, wastePct: null },
      { ingredientId: null, subRecipeId: "sauce", quantity: 1, wastePct: null },
    ] }],
  ]);
  const allergens = deriveRecipeAllergens("dish", recipes, new Map([
    ["flour", ["GLUTEN"]],
    ["milk", ["MILK"]],
  ]));
  assert.deepEqual(allergens, ["GLUTEN", "MILK"]);
  assert.equal(EU_ALLERGENS.length, 14);
});

test("UBL 2.1 invoice parser reads OIB, dates, net, VAT split and lines", () => {
  const parsed = parseUblInvoice(SAMPLE_INVOICE);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.invoice.invoiceNumber, "RAC-2026-001");
  assert.equal(parsed.invoice.issueDate, "2026-12-22");
  assert.equal(parsed.invoice.supplierOib, SAMPLE_OIB);
  assert.equal(parsed.invoice.netAmount, 10);
  assert.equal(parsed.invoice.vatAmount, 1.3);
  assert.equal(parsed.invoice.vatSplits[0]?.vatRatePct, 13);
  assert.equal(parsed.invoice.lines[0]?.articleName, "Piletina kg");
  assert.equal(parsed.invoice.lines[0]?.unitPriceNet, 5);
  assert.equal(parsed.invoice.lines[0]?.lineTotalNet, 10);
});

test("last completed ISO week is the Monday routine window", () => {
  const week = lastCompletedIsoWeek("2026-12-29");
  assert.equal(week.from, "2026-12-21");
  assert.equal(week.to, "2026-12-27");
});

test("manual SQL and nav labels exist for phase 3", () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261229210000_phase3_ops/migration.sql", import.meta.url));
  const sql = readFileSync(new URL("../prisma/manual/20261229210000_phase3_ops.sql", import.meta.url), "utf8");
  const shell = readFileSync(new URL("../components/AppShell.tsx", import.meta.url), "utf8");
  const checksum = createHash("sha256").update(migration).digest("hex");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "IngredientAllergen"/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "EInvoice"/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "Phase3Settings"/);
  assert.match(sql, /20261229210000_phase3_ops/);
  assert.match(sql, /20261229200000_phase2_ops/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, new RegExp(checksum));
  assert.match(shell, /Menu engineering/);
  assert.match(shell, /\/allergens/);
  assert.match(shell, /\/eracun/);
  assert.match(shell, /\/inventura/);
  assert.match(shell, /\/clock/);
});
