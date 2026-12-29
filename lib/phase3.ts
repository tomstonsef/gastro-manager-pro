import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { isMissingRelation } from "@/lib/errors";
import {
  articleKey,
  computeRecipeCost,
  isoDate,
  monthRange,
  priceChangePct,
  roundMoney,
  supplierKey,
  utcDate,
  weekRange,
  type IngredientCostInput,
  type RecipeCostInput,
  type RecipeKindName,
} from "@/lib/food-cost-rules";
import { importPurchaseLinesJson, loadFoodCostReport, loadSupplierPricesBoard } from "@/lib/food-cost";
import {
  DEFAULT_FOOD_COST_VARIANCE_ALERT_EUR,
  DEFAULT_LABOUR_TARGET_PCT,
  DEFAULT_WASTE_ALERT_EUR,
  EU_ALLERGENS,
  PHASE3_FORBIDDEN,
  allergenListLabel,
  classifyMenuEngineering,
  deriveRecipeAllergens,
  isEuAllergen,
  labourOverTarget,
  lastCompletedIsoWeek,
  type EuAllergenCode,
} from "@/lib/phase3-rules";
import { canManageCompany, canManageFinance, canManageFoodCost, canManageSupplierSpending } from "@/lib/permissions";
import { loadPhase2Settings } from "@/lib/phase2";
import { prisma } from "@/lib/prisma";
import { loadLabourWarnings } from "@/lib/roster-plan";
import { parseUblInvoice } from "@/lib/ubl-invoice";
import { loadWeeklyResult } from "@/lib/weekly-result";
import { weekKey } from "@/lib/weekly-result-rules";
import { zagrebDay } from "@/lib/ops-rules";
import { buildXlsx } from "@/lib/xlsx";

export class Phase3Error extends Error {
  constructor(message: string) {
    super(message);
    this.name = "Phase3Error";
  }
}

function decimal(value: Prisma.Decimal | number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

function assertFoodReader(actor: CurrentUser) {
  if (!canManageFoodCost(actor.role)) throw new Phase3Error(PHASE3_FORBIDDEN);
}

function assertFinanceReader(actor: CurrentUser) {
  if (!canManageFinance(actor.role)) throw new Phase3Error(PHASE3_FORBIDDEN);
}

async function loadRecipeGraph(companyId: string) {
  const [recipes, ingredients] = await Promise.all([
    prisma.recipe.findMany({
      where: { companyId },
      include: { lines: { orderBy: { sortOrder: "asc" } }, brand: { select: { id: true, name: true } } },
    }),
    prisma.foodIngredient.findMany({ where: { companyId } }),
  ]);
  const recipeMap = new Map<string, RecipeCostInput>();
  for (const recipe of recipes) {
    recipeMap.set(recipe.id, {
      id: recipe.id,
      name: recipe.name,
      kind: recipe.kind as RecipeKindName,
      yieldQty: decimal(recipe.yieldQty),
      wastePct: decimal(recipe.wastePct),
      vatRatePct: decimal(recipe.vatRatePct),
      sellingPriceGross: recipe.sellingPriceGross === null ? null : decimal(recipe.sellingPriceGross),
      sellingPriceNet: recipe.sellingPriceNet === null ? null : decimal(recipe.sellingPriceNet),
      targetFoodCostPct: recipe.targetFoodCostPct === null ? null : decimal(recipe.targetFoodCostPct),
      lines: recipe.lines.map((line) => ({
        ingredientId: line.ingredientId,
        subRecipeId: line.subRecipeId,
        quantity: decimal(line.quantity),
        wastePct: line.wastePct === null ? null : decimal(line.wastePct),
      })),
    });
  }
  const ingredientMap = new Map<string, IngredientCostInput>();
  for (const item of ingredients) {
    ingredientMap.set(item.id, {
      id: item.id,
      name: item.name,
      unit: item.unit,
      groupName: item.groupName,
      currentNetPrice: decimal(item.currentNetPrice),
    });
  }
  return { recipes, ingredients, recipeMap, ingredientMap };
}

export async function loadMenuEngineering(
  actor: CurrentUser,
  input: { grain: "week" | "month"; date: string; locationId?: string | null; brandId?: string | null },
) {
  assertFoodReader(actor);
  const range = input.grain === "month"
    ? monthRange(Number(input.date.slice(0, 4)), Number(input.date.slice(5, 7)))
    : weekRange(input.date);
  if (!range) throw new Phase3Error("Razdoblje nije ispravno.");
  const locationId = input.locationId?.trim() || null;
  const brandId = input.brandId?.trim() || null;
  const [{ recipes, recipeMap, ingredientMap }, sales, maps, locations, brands] = await Promise.all([
    loadRecipeGraph(actor.companyId),
    prisma.remarisItemSale.findMany({
      where: {
        companyId: actor.companyId,
        date: { gte: utcDate(range.from), lte: utcDate(range.to) },
        ...(locationId ? { locationId } : {}),
      },
    }),
    prisma.remarisArticleMap.findMany({ where: { companyId: actor.companyId } }),
    prisma.location.findMany({ where: { companyId: actor.companyId, isActive: true }, select: { id: true, name: true } }),
    prisma.woltBrand.findMany({ where: { companyId: actor.companyId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const mapByKey = new Map(maps.map((row) => [row.articleKey, row]));
  const mapByCode = new Map(maps.filter((row) => row.articleCode).map((row) => [row.articleCode, row]));
  const sold = new Map<string, { quantity: number; salesNet: number }>();
  let unmappedQty = 0;
  for (const sale of sales) {
    const mapped = mapByCode.get(sale.articleCode) ?? mapByKey.get(sale.articleKey);
    const recipe = mapped?.recipeId ? recipes.find((row) => row.id === mapped.recipeId) : null;
    const saleBrand = mapped?.brandId ?? recipe?.brandId ?? null;
    if (brandId && saleBrand !== brandId) continue;
    if (!mapped?.recipeId || !recipeMap.has(mapped.recipeId)) {
      unmappedQty += decimal(sale.quantity);
      continue;
    }
    const current = sold.get(mapped.recipeId) ?? { quantity: 0, salesNet: 0 };
    current.quantity += decimal(sale.quantity);
    current.salesNet = roundMoney(current.salesNet + decimal(sale.netAmount));
    sold.set(mapped.recipeId, current);
  }
  const dishes = recipes.filter((recipe) => recipe.kind === "DISH" && recipe.isActive && (!brandId || recipe.brandId === brandId));
  const rows = dishes.map((recipe) => {
    const cost = computeRecipeCost(recipe.id, recipeMap, ingredientMap, 30);
    const sale = sold.get(recipe.id) ?? { quantity: 0, salesNet: 0 };
    return {
      recipeId: recipe.id,
      name: recipe.name,
      brandId: recipe.brandId,
      brandName: recipe.brand?.name ?? "Zajedničko",
      quantity: sale.quantity,
      salesNet: sale.salesNet,
      portionCost: cost.portionCost,
      sellingPriceNet: cost.sellingPriceNet,
      contributionMargin: cost.margin,
    };
  });
  const items = classifyMenuEngineering(rows).sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name, "hr"));
  const counts = { STAR: 0, PLOWHORSE: 0, PUZZLE: 0, DOG: 0 };
  for (const item of items) {
    if (item.quadrant) counts[item.quadrant] += 1;
  }
  return {
    grain: input.grain,
    from: range.from,
    to: range.to,
    locationId,
    brandId,
    locations,
    brands,
    unmappedQty,
    counts,
    items,
    salesNet: roundMoney(items.reduce((sum, item) => sum + item.salesNet, 0)),
  };
}

export async function exportMenuEngineering(
  actor: CurrentUser,
  input: { grain: "week" | "month"; date: string; locationId?: string | null; brandId?: string | null },
) {
  const report = await loadMenuEngineering(actor, input);
  const bytes = buildXlsx([
    {
      name: "Menu engineering bez PDV-a",
      rows: [
        ["Jelo", "Brend", "Količina", "Prodaja neto bez PDV-a (€)", "Trošak porcije bez PDV-a (€)", "Neto cijena bez PDV-a (€)", "Marža doprinosa bez PDV-a (€)", "Udio %", "Kvadrant", "Preporuka"],
        ...report.items.map((item) => [
          item.name,
          item.brandName,
          item.quantity,
          item.salesNet,
          item.portionCost,
          item.sellingPriceNet ?? "",
          item.contributionMargin ?? "",
          item.popularityShare,
          item.quadrant ?? "",
          item.recommendation,
        ]),
      ],
    },
  ]);
  return { bytes, fileName: `menu-engineering-${report.from}-${report.to}.xlsx` };
}

async function loadAllergenMap(companyId: string) {
  const rows = await prisma.ingredientAllergen.findMany({ where: { companyId } });
  const map = new Map<string, EuAllergenCode[]>();
  for (const row of rows) {
    const list = map.get(row.ingredientId) ?? [];
    if (isEuAllergen(row.allergen)) list.push(row.allergen);
    map.set(row.ingredientId, list);
  }
  return map;
}

export async function loadAllergenBoard(actor: CurrentUser, brandId?: string | null) {
  assertFoodReader(actor);
  const [{ recipes, ingredients, recipeMap }, allergenMap, brands] = await Promise.all([
    loadRecipeGraph(actor.companyId),
    loadAllergenMap(actor.companyId),
    prisma.woltBrand.findMany({ where: { companyId: actor.companyId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const dishes = recipes
    .filter((recipe) => recipe.kind === "DISH" && recipe.isActive && (!brandId || recipe.brandId === brandId))
    .map((recipe) => {
      const codes = deriveRecipeAllergens(recipe.id, recipeMap, allergenMap);
      return {
        id: recipe.id,
        name: recipe.name,
        brandId: recipe.brandId,
        brandName: recipe.brand?.name ?? "Zajedničko",
        allergens: codes,
        allergenLabel: allergenListLabel(codes),
      };
    })
    .sort((a, b) => a.brandName.localeCompare(b.brandName, "hr") || a.name.localeCompare(b.name, "hr"));
  return {
    brands,
    brandId: brandId ?? null,
    allergens: EU_ALLERGENS,
    ingredients: ingredients
      .filter((item) => item.isActive)
      .map((item) => ({
        id: item.id,
        name: item.name,
        unit: item.unit,
        allergens: allergenMap.get(item.id) ?? [],
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "hr")),
    dishes,
  };
}

export async function saveIngredientAllergens(actor: CurrentUser, ingredientId: string, allergens: string[]) {
  assertFoodReader(actor);
  const ingredient = await prisma.foodIngredient.findFirst({ where: { id: ingredientId, companyId: actor.companyId } });
  if (!ingredient) throw new Phase3Error("Namirnica nije pronađena.");
  const codes = [...new Set(allergens.filter(isEuAllergen))];
  await prisma.$transaction([
    prisma.ingredientAllergen.deleteMany({ where: { ingredientId, companyId: actor.companyId } }),
    ...codes.map((allergen) =>
      prisma.ingredientAllergen.create({
        data: { companyId: actor.companyId, ingredientId, allergen },
      }),
    ),
  ]);
  await writeAudit(actor, "UPDATE", "IngredientAllergen", ingredientId, `Alergeni namirnice: ${ingredient.name}`);
  return { ok: true, allergens: codes };
}

export async function exportAllergens(actor: CurrentUser, brandId?: string | null, format: "xlsx" | "wolt" = "xlsx") {
  const board = await loadAllergenBoard(actor, brandId);
  if (format === "wolt") {
    const bytes = buildXlsx([
      {
        name: "Wolt alergeni",
        rows: [
          ["Brend", "Jelo", ...EU_ALLERGENS.map((code) => code), "Alergeni"],
          ...board.dishes.map((dish) => [
            dish.brandName,
            dish.name,
            ...EU_ALLERGENS.map((code) => (dish.allergens.includes(code) ? "DA" : "NE")),
            dish.allergenLabel,
          ]),
        ],
      },
    ]);
    return { bytes, fileName: "wolt-alergeni.xlsx" };
  }
  const bytes = buildXlsx([
    {
      name: "Alergeni jela",
      rows: [
        ["Brend", "Jelo", "Alergeni (EU 1169/2011)"],
        ...board.dishes.map((dish) => [dish.brandName, dish.name, dish.allergenLabel]),
      ],
    },
    {
      name: "Alergeni namirnica",
      rows: [
        ["Namirnica", "Jedinica", "Alergeni"],
        ...board.ingredients.map((item) => [item.name, item.unit, allergenListLabel(item.allergens)]),
      ],
    },
  ]);
  return { bytes, fileName: "alergeni.xlsx" };
}

export async function loadEInvoiceBoard(actor: CurrentUser) {
  if (!canManageSupplierSpending(actor.role)) throw new Phase3Error(PHASE3_FORBIDDEN);
  const invoices = await prisma.eInvoice.findMany({
    where: { companyId: actor.companyId },
    include: { lines: { orderBy: { lineIndex: "asc" } }, vatSplits: true },
    orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
    take: 200,
  });
  return {
    invoices: invoices.map((invoice) => ({
      id: invoice.id,
      documentType: invoice.documentType,
      supplierOib: invoice.supplierOib,
      supplierName: invoice.supplierName,
      invoiceNumber: invoice.invoiceNumber,
      issueDate: isoDate(invoice.issueDate),
      dueDate: invoice.dueDate ? isoDate(invoice.dueDate) : null,
      netAmount: decimal(invoice.netAmount),
      vatAmount: decimal(invoice.vatAmount),
      grossAmount: decimal(invoice.grossAmount),
      matchStatus: invoice.matchStatus,
      purchaseLinesImported: invoice.purchaseLinesImported,
      lineCount: invoice.lines.length,
      vatSplits: invoice.vatSplits.map((split) => ({
        vatRatePct: decimal(split.vatRatePct),
        taxableAmount: decimal(split.taxableAmount),
        taxAmount: decimal(split.taxAmount),
      })),
    })),
  };
}

async function matchExistingPurchase(actor: CurrentUser, invoice: { supplierOib: string; supplierName: string; invoiceNumber: string; issueDate: string; netAmount: number }) {
  const spend = await prisma.remarisSupplierSpend.findFirst({
    where: {
      companyId: actor.companyId,
      documentNumber: invoice.invoiceNumber,
    },
    select: { id: true, supplierName: true, netAmount: true },
  });
  if (spend) return { status: "MATCHED_SPEND" as const, spendId: spend.id, receiptId: null as string | null };
  const receipt = await prisma.goodsReceipt.findFirst({
    where: {
      companyId: actor.companyId,
      OR: [{ invoiceNumber: invoice.invoiceNumber }, { receiptNumber: invoice.invoiceNumber }],
    },
    select: { id: true },
  });
  if (receipt) return { status: "MATCHED_RECEIPT" as const, spendId: null as string | null, receiptId: receipt.id };
  const existingLines = await prisma.purchaseLine.findFirst({
    where: {
      companyId: actor.companyId,
      invoiceNumber: invoice.invoiceNumber,
      ...(invoice.supplierOib ? { supplierOib: invoice.supplierOib } : { supplierName: invoice.supplierName }),
    },
    select: { id: true },
  });
  if (existingLines) return { status: "DUPLICATE" as const, spendId: null as string | null, receiptId: null as string | null };
  return { status: "NEW" as const, spendId: null as string | null, receiptId: null as string | null };
}

export async function importEInvoiceXml(actor: CurrentUser, input: { fileName: string; xml: string; feedPurchaseLines?: boolean }) {
  if (!canManageSupplierSpending(actor.role)) throw new Phase3Error("Uvoz eRačuna rade vlasnik, administrator i voditelj.");
  const parsed = parseUblInvoice(input.xml);
  if (!parsed.ok) throw new Phase3Error(parsed.error);
  const invoice = parsed.invoice;
  const xmlSha256 = createHash("sha256").update(input.xml).digest("hex");
  const duplicate = await prisma.eInvoice.findFirst({
    where: {
      companyId: actor.companyId,
      OR: [
        { xmlSha256 },
        { supplierOib: invoice.supplierOib, invoiceNumber: invoice.invoiceNumber, documentType: invoice.documentType },
      ],
    },
  });
  if (duplicate) {
    return { duplicate: true, id: duplicate.id, matchStatus: duplicate.matchStatus, invoiceNumber: duplicate.invoiceNumber };
  }
  const match = await matchExistingPurchase(actor, invoice);
  const created = await prisma.eInvoice.create({
    data: {
      companyId: actor.companyId,
      documentType: invoice.documentType,
      supplierOib: invoice.supplierOib,
      supplierName: invoice.supplierName,
      invoiceNumber: invoice.invoiceNumber,
      issueDate: utcDate(invoice.issueDate),
      dueDate: invoice.dueDate ? utcDate(invoice.dueDate) : null,
      currency: invoice.currency,
      netAmount: invoice.netAmount.toFixed(2),
      vatAmount: invoice.vatAmount.toFixed(2),
      grossAmount: invoice.grossAmount.toFixed(2),
      xmlSha256,
      matchStatus: match.status,
      matchedSpendId: match.spendId,
      matchedReceiptId: match.receiptId,
      createdById: actor.id,
      updatedAt: new Date(),
      lines: {
        create: invoice.lines.map((line) => ({
          lineIndex: line.lineIndex,
          articleName: line.articleName,
          quantity: line.quantity.toFixed(4),
          unitPriceNet: line.unitPriceNet.toFixed(4),
          lineTotalNet: line.lineTotalNet.toFixed(2),
          vatRatePct: line.vatRatePct.toFixed(2),
          vatAmount: line.vatAmount.toFixed(2),
        })),
      },
      vatSplits: {
        create: invoice.vatSplits.map((split) => ({
          vatRatePct: split.vatRatePct.toFixed(2),
          taxableAmount: split.taxableAmount.toFixed(2),
          taxAmount: split.taxAmount.toFixed(2),
        })),
      },
    },
  });

  let purchaseLines = 0;
  const shouldFeed = input.feedPurchaseLines !== false && match.status === "NEW";
  if (shouldFeed) {
    try {
      const result = await importPurchaseLinesJson(actor, {
        lines: invoice.lines.map((line) => ({
          warehouse: "ERACUN",
          documentDate: invoice.issueDate,
          documentNumber: invoice.invoiceNumber,
          supplierOib: invoice.supplierOib,
          supplierName: invoice.supplierName,
          articleName: line.articleName,
          unitPriceNet: line.unitPriceNet,
          quantity: line.quantity,
          discountAmount: 0,
          lineTotalNet: line.lineTotalNet,
          lineIndex: line.lineIndex,
          invoiceNumber: invoice.invoiceNumber,
        })),
      });
      purchaseLines = result.upserted;
      await prisma.purchaseLine.updateMany({
        where: {
          companyId: actor.companyId,
          warehouse: "ERACUN",
          documentNumber: invoice.invoiceNumber,
          documentDate: utcDate(invoice.issueDate),
        },
        data: { source: "ERACUN_UBL" },
      });
      await prisma.eInvoice.update({
        where: { id: created.id },
        data: { purchaseLinesImported: true, matchStatus: "IMPORTED", updatedAt: new Date() },
      });
    } catch (error) {
      if (!isMissingRelation(error)) throw error;
    }
  }

  await writeAudit(actor, "IMPORT", "EInvoice", created.id, `Uvoz eRačuna ${invoice.invoiceNumber} · ${invoice.supplierName}`);
  return {
    duplicate: false,
    id: created.id,
    matchStatus: shouldFeed && purchaseLines > 0 ? "IMPORTED" : match.status,
    invoiceNumber: invoice.invoiceNumber,
    supplierName: invoice.supplierName,
    supplierOib: invoice.supplierOib,
    netAmount: invoice.netAmount,
    vatAmount: invoice.vatAmount,
    lineCount: invoice.lines.length,
    purchaseLines,
    supplierKey: supplierKey(invoice.supplierOib, invoice.supplierName),
    articleKeys: invoice.lines.map((line) => articleKey(line.articleName, "")),
  };
}

async function ensurePhase3Settings(companyId: string) {
  const existing = await prisma.phase3Settings.findUnique({ where: { companyId } });
  if (existing) {
    return {
      labourTargetPct: decimal(existing.labourTargetPct),
      foodCostVarianceAlertEur: decimal(existing.foodCostVarianceAlertEur),
      wasteAlertEur: decimal(existing.wasteAlertEur),
    };
  }
  try {
    const created = await prisma.phase3Settings.create({ data: { companyId, updatedAt: new Date() } });
    return {
      labourTargetPct: decimal(created.labourTargetPct),
      foodCostVarianceAlertEur: decimal(created.foodCostVarianceAlertEur),
      wasteAlertEur: decimal(created.wasteAlertEur),
    };
  } catch (error) {
    if (isMissingRelation(error)) {
      return {
        labourTargetPct: DEFAULT_LABOUR_TARGET_PCT,
        foodCostVarianceAlertEur: DEFAULT_FOOD_COST_VARIANCE_ALERT_EUR,
        wasteAlertEur: DEFAULT_WASTE_ALERT_EUR,
      };
    }
    throw error;
  }
}

export async function savePhase3Settings(actor: CurrentUser, input: Record<string, unknown>) {
  if (!canManageCompany(actor.role)) throw new Phase3Error("Postavke mijenjaju vlasnik i administrator.");
  const labourTargetPct = Number(String(input.labourTargetPct ?? DEFAULT_LABOUR_TARGET_PCT).replace(",", "."));
  const foodCostVarianceAlertEur = Number(String(input.foodCostVarianceAlertEur ?? DEFAULT_FOOD_COST_VARIANCE_ALERT_EUR).replace(",", "."));
  const wasteAlertEur = Number(String(input.wasteAlertEur ?? DEFAULT_WASTE_ALERT_EUR).replace(",", "."));
  if (![labourTargetPct, foodCostVarianceAlertEur, wasteAlertEur].every((value) => Number.isFinite(value) && value >= 0)) {
    throw new Phase3Error("Pragovi moraju biti pozitivni brojevi.");
  }
  await prisma.phase3Settings.upsert({
    where: { companyId: actor.companyId },
    create: {
      companyId: actor.companyId,
      labourTargetPct: labourTargetPct.toFixed(2),
      foodCostVarianceAlertEur: foodCostVarianceAlertEur.toFixed(2),
      wasteAlertEur: wasteAlertEur.toFixed(2),
      updatedAt: new Date(),
    },
    update: {
      labourTargetPct: labourTargetPct.toFixed(2),
      foodCostVarianceAlertEur: foodCostVarianceAlertEur.toFixed(2),
      wasteAlertEur: wasteAlertEur.toFixed(2),
    },
  });
  await writeAudit(actor, "UPDATE", "Phase3Settings", actor.companyId, "Ažurirani pragovi tjednih upozorenja");
  return { ok: true };
}

export async function loadWeeklyAlerts(actor: CurrentUser, input: { today?: string; locationId?: string | null; week?: string | null }) {
  assertFinanceReader(actor);
  const today = input.today && /^\d{4}-\d{2}-\d{2}$/.test(input.today) ? input.today : zagrebDay(new Date());
  const last = lastCompletedIsoWeek(today);
  const locationId = input.locationId?.trim() || null;
  const settings = await ensurePhase3Settings(actor.companyId);
  try {
    const phase2 = await loadPhase2Settings(actor.companyId);
    settings.labourTargetPct = phase2.labourTargetPct;
  } catch (error) {
    if (!isMissingRelation(error)) throw error;
  }

  let weekly: Awaited<ReturnType<typeof loadWeeklyResult>> | null = null;
  try {
    weekly = await loadWeeklyResult(actor, {
      year: Number(last.from.slice(0, 4)),
      week: input.week ?? undefined,
      locationId,
      today: last.to,
      basis: "net",
    });
  } catch (error) {
    if (!isMissingRelation(error)) throw error;
  }

  const selected = input.week
    ? weekly?.selected ?? null
    : weekly?.weeks.find((week) => week.from === last.from) ?? (weekly?.selected.from === last.from ? weekly.selected : null);
  const weekMeta = selected
    ? { year: selected.year, week: selected.week, key: weekKey(selected.year, selected.week), from: selected.from, to: selected.to }
    : { year: Number(last.from.slice(0, 4)), week: 0, key: "", from: last.from, to: last.to };

  let foodCostVariance: {
    theoreticalCost: number;
    actualCost: number;
    varianceEur: number;
    variancePp: number | null;
    overThreshold: boolean;
  } | null = null;
  try {
    const report = await loadFoodCostReport(actor, { grain: "week", date: last.from, locationId });
    if (report.hasData) {
      foodCostVariance = {
        theoreticalCost: report.theoreticalCost,
        actualCost: report.actualCost,
        varianceEur: report.varianceEur,
        variancePp: report.variancePp,
        overThreshold: Math.abs(report.varianceEur) >= settings.foodCostVarianceAlertEur,
      };
    }
  } catch (error) {
    if (!isMissingRelation(error)) throw error;
  }

  const labourPct = selected?.labourPct ?? null;
  const labour = {
    labourPct,
    targetPct: settings.labourTargetPct,
    overTarget: labourOverTarget(labourPct, settings.labourTargetPct),
    payroll: selected?.payroll ?? null,
    revenue: selected?.revenue ?? null,
  };

  let supplierPriceIncreases: { articleName: string; supplierName: string; previous: number; current: number; changePct: number; date: string }[] = [];
  try {
    const board = await loadSupplierPricesBoard(actor, {});
    supplierPriceIncreases = board.alerts
      .filter((alert) => alert.changePct > 0 && alert.date >= last.from && alert.date <= last.to)
      .map((alert) => ({
        articleName: alert.articleName,
        supplierName: alert.supplierName,
        previous: alert.previous,
        current: alert.current,
        changePct: alert.changePct,
        date: alert.date,
      }));
  } catch (error) {
    if (!isMissingRelation(error)) throw error;
  }

  let woltCommissionChanges: { brand: string; fromPct: number | null; toPct: number | null; source: string; detail: string }[] = [];
  try {
    const notices = await prisma.woltCommissionNotice.findMany({
      where: {
        companyId: actor.companyId,
        emailDate: { gte: new Date(`${last.from}T00:00:00.000Z`), lte: new Date(`${last.to}T23:59:59.000Z`) },
      },
      orderBy: { emailDate: "desc" },
      take: 50,
    });
    woltCommissionChanges = notices.map((notice) => ({
      brand: notice.venue || notice.menuItem || "Wolt",
      fromPct: notice.rateFromPct === null ? null : decimal(notice.rateFromPct),
      toPct: notice.rateToPct === null ? null : decimal(notice.rateToPct),
      source: "notice",
      detail: notice.subject || notice.effectiveFromText || "Promjena provizije",
    }));
    const periods = await prisma.woltSettlementPeriod.findMany({
      where: { companyId: actor.companyId, periodTo: { gte: utcDate(last.from) } },
      include: { brand: { select: { name: true } } },
      orderBy: [{ brandId: "asc" }, { periodFrom: "asc" }],
    });
    const byBrand = new Map<string, typeof periods>();
    for (const period of periods) {
      const list = byBrand.get(period.brandId) ?? [];
      list.push(period);
      byBrand.set(period.brandId, list);
    }
    for (const list of byBrand.values()) {
      for (let i = 1; i < list.length; i += 1) {
        const previous = decimal(list[i - 1]!.effectiveCommissionPct);
        const current = decimal(list[i]!.effectiveCommissionPct);
        const change = priceChangePct(current, previous);
        const inWeek = isoDate(list[i]!.periodTo) >= last.from && isoDate(list[i]!.periodFrom) <= last.to;
        if (inWeek && change !== null && Math.abs(change) >= 1) {
          woltCommissionChanges.push({
            brand: list[i]!.brand.name,
            fromPct: previous,
            toPct: current,
            source: "settlement",
            detail: `Efektivna provizija ${previous} % → ${current} %`,
          });
        }
      }
    }
  } catch (error) {
    if (!isMissingRelation(error)) throw error;
  }

  let waste: { quantity: number; estimatedNet: number; overThreshold: boolean; source: string } | null = null;
  let wasteLogReady = false;
  try {
    const entries = await prisma.wasteEntry.findMany({
      where: {
        companyId: actor.companyId,
        occurredOn: { gte: utcDate(last.from), lte: utcDate(last.to) },
        ...(locationId ? { locationId } : {}),
      },
    });
    const quantity = entries.reduce((sum, row) => sum + decimal(row.quantity), 0);
    const estimatedNet = roundMoney(entries.reduce((sum, row) => sum + decimal(row.netCost), 0));
    waste = {
      quantity,
      estimatedNet,
      overThreshold: estimatedNet >= settings.wasteAlertEur,
      source: "waste_log",
    };
    wasteLogReady = true;
  } catch (error) {
    if (!isMissingRelation(error)) throw error;
    try {
      const movements = await prisma.stockMovement.findMany({
        where: {
          companyId: actor.companyId,
          kind: "WASTE",
          createdAt: { gte: new Date(`${last.from}T00:00:00.000Z`), lte: new Date(`${last.to}T23:59:59.000Z`) },
          ...(locationId ? { locationId } : {}),
        },
        include: { item: { select: { lastUnitPriceCents: true } } },
      });
      const quantity = movements.reduce((sum, row) => sum + Math.abs(decimal(row.quantity)), 0);
      const estimatedNet = roundMoney(movements.reduce((sum, row) => {
        const unit = row.unitPriceCents ?? row.item.lastUnitPriceCents ?? 0;
        return sum + Math.abs(decimal(row.quantity)) * (unit / 100);
      }, 0));
      waste = {
        quantity,
        estimatedNet,
        overThreshold: estimatedNet >= settings.wasteAlertEur,
        source: "inventory_waste_movements",
      };
    } catch (fallbackError) {
      if (!isMissingRelation(fallbackError)) throw fallbackError;
    }
  }

  let labourWarnings: { fullName: string; code: string; message: string }[] = [];
  try {
    const warnings = await loadLabourWarnings(actor, utcDate(last.from), utcDate(last.to));
    labourWarnings = warnings.slice(0, 30).map((row) => ({
      fullName: row.fullName,
      code: row.code,
      message: row.message,
    }));
  } catch (error) {
    if (!isMissingRelation(error)) throw error;
  }

  return {
    basis: "net" as const,
    currency: "EUR",
    moneyLabel: "bez PDV-a",
    generatedFor: "monday_routine",
    week: weekMeta,
    locationId,
    result: selected
      ? {
          revenue: selected.revenue,
          expense: selected.expense,
          result: selected.result,
          labourPct: selected.labourPct,
          foodCostPct: selected.foodCostPct,
        }
      : null,
    settings,
    exceptions: {
      foodCostVariance,
      labour,
      supplierPriceIncreases,
      woltCommissionChanges,
      waste,
      labourWarnings,
    },
    ready: {
      weeklyResult: Boolean(weekly),
      foodCost: foodCostVariance !== null,
      wasteLog: wasteLogReady,
    },
  };
}
