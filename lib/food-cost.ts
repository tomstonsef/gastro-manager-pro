import "server-only";
import type { Prisma } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { isMissingRelation } from "@/lib/errors";
import {
  DEFAULT_DRINK_VAT_PCT,
  DEFAULT_FOOD_VAT_PCT,
  DEFAULT_PRICE_ALERT_PCT,
  DEFAULT_TARGET_FOOD_COST_PCT,
  FOOD_COST_FORBIDDEN,
  FOOD_COST_IMPORT_FORBIDDEN,
  ITEM_SALES_SHEET,
  PRIMKE_LINES_SHEET,
  PURCHASE_LINE_IMPORT_FORBIDDEN,
  RECIPE_KINDS,
  aggregateItemSales,
  articleKey,
  computeRecipeCost,
  defaultVatForName,
  explodeRecipeIngredients,
  foldKey,
  inferGroup,
  inferUnit,
  isoDate,
  monthRange,
  netFromGross,
  parseFlexibleDate,
  parseItemSalesImport,
  parsePrice,
  parsePurchaseLinesImport,
  parseQty,
  priceChangePct,
  buildSupplierPriceAlert,
  detectGenericArticle,
  roundMoney,
  roundPrice,
  rowsToItemSaleLines,
  rowsToPurchaseLines,
  utcDate,
  variancePctPoints,
  weekRange,
  type AggregatedItemSale,
  type FoodCostSettingsView,
  type IngredientCostInput,
  type ParsedPurchaseLine,
  type RecipeCostInput,
  type RecipeKindName,
} from "@/lib/food-cost-rules";
import { canManageCompany, canManageFinance, canManageSupplierSpending } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { readSpreadsheetRows, readXlsxBestSheet } from "@/lib/spreadsheet-read";
import { DEFAULT_REMARIS_OBJECT_MAP, matchLocationHint } from "@/lib/weekly-result-rules";
import { buildXlsx } from "@/lib/xlsx";

export class FoodCostError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FoodCostError";
  }
}

function decimal(value: Prisma.Decimal | number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

function assertReader(actor: CurrentUser) {
  if (!canManageFinance(actor.role)) throw new FoodCostError(FOOD_COST_FORBIDDEN);
}

function money4(value: number): string {
  return roundPrice(value).toFixed(4);
}

function money2(value: number): string {
  return roundMoney(value).toFixed(2);
}

function qty3(value: number): string {
  return value.toFixed(3);
}

async function ensureSettings(companyId: string): Promise<FoodCostSettingsView> {
  const existing = await prisma.foodCostSettings.findUnique({ where: { companyId } });
  if (existing) {
    return {
      targetFoodCostPct: decimal(existing.targetFoodCostPct),
      priceAlertPct: decimal(existing.priceAlertPct),
      defaultFoodVatPct: decimal(existing.defaultFoodVatPct),
      defaultDrinkVatPct: decimal(existing.defaultDrinkVatPct),
    };
  }
  const created = await prisma.foodCostSettings.create({
    data: { companyId, updatedAt: new Date() },
  });
  return {
    targetFoodCostPct: decimal(created.targetFoodCostPct),
    priceAlertPct: decimal(created.priceAlertPct),
    defaultFoodVatPct: decimal(created.defaultFoodVatPct),
    defaultDrinkVatPct: decimal(created.defaultDrinkVatPct),
  };
}

export async function loadRecipeGraph(companyId: string) {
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

export async function loadRecipesBoard(actor: CurrentUser) {
  assertReader(actor);
  const settings = await ensureSettings(actor.companyId);
  await syncGenericFlags(actor.companyId);
  const [{ recipes, ingredients, recipeMap, ingredientMap }, brands] = await Promise.all([
    loadRecipeGraph(actor.companyId),
    prisma.woltBrand.findMany({
      where: { companyId: actor.companyId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const dishes = recipes.map((recipe) => {
    const cost = computeRecipeCost(recipe.id, recipeMap, ingredientMap, settings.targetFoodCostPct);
    return {
      id: recipe.id,
      name: recipe.name,
      kind: recipe.kind,
      brandId: recipe.brandId,
      brandName: recipe.brand?.name ?? "Zajedničko",
      yieldQty: decimal(recipe.yieldQty),
      yieldUnit: recipe.yieldUnit,
      wastePct: decimal(recipe.wastePct),
      vatRatePct: decimal(recipe.vatRatePct),
      sellingPriceGross: recipe.sellingPriceGross === null ? null : decimal(recipe.sellingPriceGross),
      sellingPriceNet: cost.sellingPriceNet,
      portionCost: cost.portionCost,
      margin: cost.margin,
      marginPct: cost.marginPct,
      foodCostPct: cost.foodCostPct,
      overTarget: cost.overTarget,
      targetFoodCostPct: recipe.targetFoodCostPct === null ? settings.targetFoodCostPct : decimal(recipe.targetFoodCostPct),
      isActive: recipe.isActive,
      lineCount: recipe.lines.length,
    };
  });
  return {
    settings,
    brands,
    canWrite: canManageFinance(actor.role),
    ingredients: ingredients.map((item) => ({
      id: item.id,
      name: item.name,
      unit: item.unit,
      groupName: item.groupName,
      currentNetPrice: decimal(item.currentNetPrice),
      priceSource: item.priceSource,
      priceLocked: item.priceLocked,
      lastPurchasePrice: item.lastPurchasePrice === null ? null : decimal(item.lastPurchasePrice),
      lastPurchaseDate: item.lastPurchaseDate ? isoDate(item.lastPurchaseDate) : null,
      lastPurchaseSupplier: item.lastPurchaseSupplier,
      genericArticle: item.genericArticle,
      genericLocked: item.genericLocked,
      isActive: item.isActive,
    })),
    recipes: dishes,
    alerts: dishes.filter((dish) => dish.kind === "DISH" && dish.overTarget),
  };
}

export async function loadRecipeDetail(actor: CurrentUser, id: string) {
  const board = await loadRecipesBoard(actor);
  const recipe = await prisma.recipe.findFirst({
    where: { id, companyId: actor.companyId },
    include: {
      brand: { select: { name: true } },
      lines: {
        orderBy: { sortOrder: "asc" },
        include: {
          ingredient: { select: { id: true, name: true, unit: true, currentNetPrice: true } },
          subRecipe: { select: { id: true, name: true, yieldUnit: true } },
        },
      },
    },
  });
  if (!recipe) throw new FoodCostError("Receptura nije pronađena.");
  const view = board.recipes.find((row) => row.id === id);
  return {
    board,
    view,
    recipe: {
      id: recipe.id,
      name: recipe.name,
      kind: recipe.kind,
      brandId: recipe.brandId,
      yieldQty: decimal(recipe.yieldQty),
      yieldUnit: recipe.yieldUnit,
      wastePct: decimal(recipe.wastePct),
      vatRatePct: decimal(recipe.vatRatePct),
      sellingPriceGross: recipe.sellingPriceGross === null ? null : decimal(recipe.sellingPriceGross),
      targetFoodCostPct: recipe.targetFoodCostPct === null ? null : decimal(recipe.targetFoodCostPct),
      notes: recipe.notes,
      lines: recipe.lines.map((line) => ({
        id: line.id,
        quantity: decimal(line.quantity),
        wastePct: line.wastePct === null ? null : decimal(line.wastePct),
        ingredient: line.ingredient ? { name: line.ingredient.name, unit: line.ingredient.unit } : null,
        subRecipe: line.subRecipe ? { name: line.subRecipe.name, yieldUnit: line.subRecipe.yieldUnit } : null,
      })),
    },
  };
}

export async function saveIngredient(actor: CurrentUser, input: Record<string, unknown>, id?: string) {
  assertReader(actor);
  const name = String(input.name ?? "").trim();
  const unit = String(input.unit ?? "").trim() || "kg";
  const groupName = String(input.groupName ?? "").trim() || inferGroup(name);
  if (!name) throw new FoodCostError("Naziv namirnice je obavezan.");
  const price = input.currentNetPrice === undefined || input.currentNetPrice === "" ? null : parsePrice(input.currentNetPrice);
  if (input.currentNetPrice !== undefined && input.currentNetPrice !== "" && price === null) {
    throw new FoodCostError("Nabavna cijena bez PDV-a nije ispravna.");
  }
  const locked = input.priceLocked === true || input.priceLocked === "true" || input.priceLocked === "on";
  const data = {
    name,
    nameKey: foldKey(name),
    unit,
    groupName,
    ...(price !== null ? { currentNetPrice: money4(price), priceLocked: locked || price !== null && input.manualPrice === true, priceSource: locked ? "MANUAL" as const : undefined } : {}),
    ...(input.priceLocked !== undefined ? { priceLocked: locked, priceSource: locked ? "MANUAL" as const : "PRIMKA" as const } : {}),
    ...(input.genericArticle !== undefined ? {
      genericArticle: input.genericArticle === true || input.genericArticle === "true" || input.genericArticle === "on",
      genericLocked: true,
    } : {}),
    isActive: input.isActive === undefined ? true : Boolean(input.isActive),
  };
  try {
    if (id) {
      const existing = await prisma.foodIngredient.findFirst({ where: { id, companyId: actor.companyId } });
      if (!existing) throw new FoodCostError("Namirnica nije pronađena.");
      const updated = await prisma.foodIngredient.update({ where: { id }, data });
      await writeAudit(actor, "UPDATE", "FoodIngredient", updated.id, `Ažurirana namirnica „${updated.name}”`);
      return updated.id;
    }
    const created = await prisma.foodIngredient.create({
      data: {
        companyId: actor.companyId,
        name,
        nameKey: foldKey(name),
        unit,
        groupName,
        currentNetPrice: money4(price ?? 0),
        priceLocked: locked,
        priceSource: locked ? "MANUAL" : "PRIMKA",
        genericArticle: input.genericArticle === true || input.genericArticle === "true" || input.genericArticle === "on",
        genericLocked: input.genericArticle !== undefined,
      },
    });
    await writeAudit(actor, "CREATE", "FoodIngredient", created.id, `Dodana namirnica „${created.name}”`);
    return created.id;
  } catch (error) {
    if (error instanceof FoodCostError) throw error;
    throw new FoodCostError("Namirnica s tim nazivom već postoji.");
  }
}

export async function saveRecipe(actor: CurrentUser, input: Record<string, unknown>, id?: string) {
  assertReader(actor);
  const settings = await ensureSettings(actor.companyId);
  const name = String(input.name ?? "").trim();
  if (!name) throw new FoodCostError("Naziv recepture je obavezan.");
  const kind = RECIPE_KINDS.includes(input.kind as RecipeKindName) ? input.kind as RecipeKindName : "DISH";
  const brandId = typeof input.brandId === "string" && input.brandId.trim() ? input.brandId.trim() : null;
  if (brandId) {
    const brand = await prisma.woltBrand.findFirst({ where: { id: brandId, companyId: actor.companyId }, select: { id: true } });
    if (!brand) throw new FoodCostError("Brend nije pronađen.");
  }
  const yieldQty = parseQty(input.yieldQty ?? 1);
  if (yieldQty === null || yieldQty <= 0) throw new FoodCostError("Prinos mora biti veći od nule.");
  const wastePct = parsePrice(input.wastePct ?? 0) ?? 0;
  const vatDefault = defaultVatForName(name, settings.defaultFoodVatPct, settings.defaultDrinkVatPct);
  const vatRatePct = parsePrice(input.vatRatePct ?? vatDefault) ?? vatDefault;
  const sellingPriceGross = input.sellingPriceGross === undefined || input.sellingPriceGross === "" ? null : parsePrice(input.sellingPriceGross);
  if (input.sellingPriceGross !== undefined && input.sellingPriceGross !== "" && sellingPriceGross === null) {
    throw new FoodCostError("Prodajna cijena nije ispravna.");
  }
  const sellingPriceNet = sellingPriceGross === null ? null : netFromGross(sellingPriceGross, vatRatePct);
  const target = input.targetFoodCostPct === undefined || input.targetFoodCostPct === "" ? null : parsePrice(input.targetFoodCostPct);
  const data = {
    brandId,
    brandKey: brandId ?? "",
    name,
    kind,
    yieldQty: qty3(yieldQty),
    yieldUnit: String(input.yieldUnit ?? "porcija").trim() || "porcija",
    wastePct: money2(wastePct),
    vatRatePct: money2(vatRatePct),
    sellingPriceGross: sellingPriceGross === null ? null : money2(sellingPriceGross),
    sellingPriceNet: sellingPriceNet === null ? null : money4(sellingPriceNet),
    targetFoodCostPct: target === null ? null : money2(target),
    notes: String(input.notes ?? "").trim() || null,
    isActive: input.isActive === undefined ? true : Boolean(input.isActive),
  };
  try {
    if (id) {
      const existing = await prisma.recipe.findFirst({ where: { id, companyId: actor.companyId } });
      if (!existing) throw new FoodCostError("Receptura nije pronađena.");
      const updated = await prisma.recipe.update({ where: { id }, data });
      await writeAudit(actor, "UPDATE", "Recipe", updated.id, `Ažurirana receptura „${updated.name}”`);
      return updated.id;
    }
    const created = await prisma.recipe.create({ data: { ...data, companyId: actor.companyId } });
    await writeAudit(actor, "CREATE", "Recipe", created.id, `Dodana receptura „${created.name}”`);
    return created.id;
  } catch (error) {
    if (error instanceof FoodCostError) throw error;
    throw new FoodCostError("Receptura s tim nazivom već postoji za taj brend.");
  }
}

export async function saveRecipeLine(actor: CurrentUser, recipeId: string, input: Record<string, unknown>) {
  assertReader(actor);
  const recipe = await prisma.recipe.findFirst({ where: { id: recipeId, companyId: actor.companyId } });
  if (!recipe) throw new FoodCostError("Receptura nije pronađena.");
  const quantity = parseQty(input.quantity);
  if (quantity === null || quantity <= 0) throw new FoodCostError("Količina nije ispravna.");
  const ingredientId = typeof input.ingredientId === "string" && input.ingredientId.trim() ? input.ingredientId.trim() : null;
  const subRecipeId = typeof input.subRecipeId === "string" && input.subRecipeId.trim() ? input.subRecipeId.trim() : null;
  if (!ingredientId && !subRecipeId) throw new FoodCostError("Odaberite namirnicu ili podrecepturu.");
  if (ingredientId && subRecipeId) throw new FoodCostError("Stavka je namirnica ili podreceptura, ne oboje.");
  if (subRecipeId === recipeId) throw new FoodCostError("Receptura ne može sadržavati samu sebe.");
  if (ingredientId) {
    const ingredient = await prisma.foodIngredient.findFirst({ where: { id: ingredientId, companyId: actor.companyId } });
    if (!ingredient) throw new FoodCostError("Namirnica nije pronađena.");
  }
  if (subRecipeId) {
    const sub = await prisma.recipe.findFirst({ where: { id: subRecipeId, companyId: actor.companyId } });
    if (!sub) throw new FoodCostError("Podreceptura nije pronađena.");
  }
  const wastePct = input.wastePct === undefined || input.wastePct === "" ? null : parsePrice(input.wastePct);
  const count = await prisma.recipeLine.count({ where: { recipeId } });
  const created = await prisma.recipeLine.create({
    data: {
      recipeId,
      ingredientId,
      subRecipeId,
      quantity: quantity.toFixed(4),
      wastePct: wastePct === null ? null : money2(wastePct),
      sortOrder: count,
    },
  });
  await writeAudit(actor, "CREATE", "RecipeLine", created.id, `Dodana stavka u recepturu „${recipe.name}”`);
  return created.id;
}

export async function deleteRecipeLine(actor: CurrentUser, id: string) {
  assertReader(actor);
  const line = await prisma.recipeLine.findFirst({
    where: { id, recipe: { companyId: actor.companyId } },
    include: { recipe: { select: { name: true } } },
  });
  if (!line) throw new FoodCostError("Stavka nije pronađena.");
  await prisma.recipeLine.delete({ where: { id } });
  await writeAudit(actor, "DELETE", "RecipeLine", id, `Obrisana stavka iz recepture „${line.recipe.name}”`);
}

export async function saveFoodCostSettings(actor: CurrentUser, input: Record<string, unknown>) {
  if (!canManageCompany(actor.role)) throw new FoodCostError("Postavke food costa mijenjaju vlasnik i administrator.");
  const target = parsePrice(input.targetFoodCostPct ?? DEFAULT_TARGET_FOOD_COST_PCT);
  const alert = parsePrice(input.priceAlertPct ?? DEFAULT_PRICE_ALERT_PCT);
  const foodVat = parsePrice(input.defaultFoodVatPct ?? DEFAULT_FOOD_VAT_PCT);
  const drinkVat = parsePrice(input.defaultDrinkVatPct ?? DEFAULT_DRINK_VAT_PCT);
  if (target === null || alert === null || foodVat === null || drinkVat === null) {
    throw new FoodCostError("Postavke nisu ispravne.");
  }
  await prisma.foodCostSettings.upsert({
    where: { companyId: actor.companyId },
    create: {
      companyId: actor.companyId,
      targetFoodCostPct: money2(target),
      priceAlertPct: money2(alert),
      defaultFoodVatPct: money2(foodVat),
      defaultDrinkVatPct: money2(drinkVat),
    },
    update: {
      targetFoodCostPct: money2(target),
      priceAlertPct: money2(alert),
      defaultFoodVatPct: money2(foodVat),
      defaultDrinkVatPct: money2(drinkVat),
    },
  });
  await writeAudit(actor, "UPDATE", "FoodCostSettings", actor.companyId, "Ažurirane postavke food costa");
  return ensureSettings(actor.companyId);
}

async function resolveLocationId(companyId: string, objectName: string, locationId: string | null): Promise<string | null> {
  if (locationId) {
    const location = await prisma.location.findFirst({ where: { id: locationId, companyId }, select: { id: true } });
    if (location) return location.id;
  }
  const maps = await prisma.remarisObjectMap.findMany({ where: { companyId }, select: { objectName: true, locationId: true } });
  const mapped = maps.find((row) => foldKey(row.objectName) === foldKey(objectName));
  if (mapped) return mapped.locationId;
  const locations = await prisma.location.findMany({ where: { companyId, isActive: true }, select: { id: true, name: true } });
  const byName = locations.find((location) => foldKey(location.name) === foldKey(objectName));
  if (byName) return byName.id;
  const preset = DEFAULT_REMARIS_OBJECT_MAP.find((item) => foldKey(item.objectName) === foldKey(objectName));
  if (preset) {
    const hinted = locations.find((location) => matchLocationHint(location.name, preset.locationHints));
    if (hinted) return hinted.id;
  }
  return null;
}

async function upsertArticles(companyId: string, rows: AggregatedItemSale[]) {
  const latest = new Map<string, AggregatedItemSale>();
  for (const row of rows) {
    const current = latest.get(row.articleCode);
    if (!current || row.date >= current.date) latest.set(row.articleCode, row);
  }
  const ids = new Map<string, string>();
  for (const row of latest.values()) {
    const lastPriceGross = row.unitPriceGross ?? (row.quantity ? row.grossAmount / row.quantity : row.grossAmount);
    const lastPriceNet = row.quantity ? row.netAmount / row.quantity : row.netAmount;
    const saved = await prisma.remarisArticle.upsert({
      where: { companyId_code: { companyId, code: row.articleCode } },
      create: {
        companyId,
        code: row.articleCode,
        name: row.articleName,
        salesGroup: row.salesGroup,
        taxGroup: row.taxGroup,
        lastPriceGross: money4(lastPriceGross),
        lastPriceNet: money4(lastPriceNet),
        vatRatePct: money2(row.vatRatePct),
        lastSoldOn: utcDate(row.date),
      },
      update: {
        name: row.articleName,
        salesGroup: row.salesGroup || undefined,
        taxGroup: row.taxGroup || undefined,
        lastPriceGross: money4(lastPriceGross),
        lastPriceNet: money4(lastPriceNet),
        vatRatePct: money2(row.vatRatePct),
        lastSoldOn: utcDate(row.date),
      },
    });
    ids.set(row.articleCode, saved.id);
    await prisma.remarisArticleMap.upsert({
      where: { companyId_articleKey: { companyId, articleKey: articleKey(row.articleName, row.articleCode) } },
      create: {
        companyId,
        articleId: saved.id,
        articleName: row.articleName,
        articleCode: row.articleCode,
        articleKey: articleKey(row.articleName, row.articleCode),
      },
      update: {
        articleId: saved.id,
        articleName: row.articleName,
        articleCode: row.articleCode,
      },
    });
  }
  return ids;
}

async function persistItemSales(actor: CurrentUser, rows: AggregatedItemSale[], replacePeriod: boolean, sourceRef: string, lineCount: number) {
  if (rows.length === 0) throw new FoodCostError("Nema agregiranih redaka za spremanje.");
  const articleIds = await upsertArticles(actor.companyId, rows);
  const dates = [...new Set(rows.map((row) => row.date))];
  const objects = [...new Set(rows.map((row) => row.objectName))];
  if (replacePeriod) {
    await prisma.remarisItemSale.deleteMany({
      where: {
        companyId: actor.companyId,
        date: { in: dates.map(utcDate) },
        objectName: { in: objects },
      },
    });
  }
  const locationCache = new Map<string, string | null>();
  const payload = [];
  for (const row of rows) {
    const cacheKey = `${row.objectName}|${row.locationId ?? ""}`;
    if (!locationCache.has(cacheKey)) {
      locationCache.set(cacheKey, await resolveLocationId(actor.companyId, row.objectName, row.locationId));
    }
    payload.push({
      companyId: actor.companyId,
      locationId: locationCache.get(cacheKey) ?? null,
      articleId: articleIds.get(row.articleCode) ?? null,
      objectName: row.objectName,
      date: utcDate(row.date),
      articleName: row.articleName,
      articleCode: row.articleCode,
      articleKey: row.articleKey,
      salesGroup: row.salesGroup,
      taxGroup: row.taxGroup,
      paymentType: row.paymentType,
      vatRatePct: money2(row.vatRatePct),
      quantity: qty3(row.quantity),
      netAmount: money2(row.netAmount),
      grossAmount: money2(row.grossAmount),
      source: row.source,
      sourceRef: sourceRef || row.sourceRef,
      createdById: actor.id,
      updatedAt: new Date(),
    });
  }
  if (replacePeriod) {
    await prisma.remarisItemSale.createMany({ data: payload });
  } else {
    for (const row of payload) {
      await prisma.remarisItemSale.upsert({
        where: {
          companyId_date_objectName_articleCode_paymentType: {
            companyId: row.companyId,
            date: row.date,
            objectName: row.objectName,
            articleCode: row.articleCode,
            paymentType: row.paymentType,
          },
        },
        create: row,
        update: {
          locationId: row.locationId,
          articleId: row.articleId,
          articleName: row.articleName,
          articleKey: row.articleKey,
          salesGroup: row.salesGroup,
          taxGroup: row.taxGroup,
          vatRatePct: row.vatRatePct,
          quantity: row.quantity,
          netAmount: row.netAmount,
          grossAmount: row.grossAmount,
          source: row.source,
          sourceRef: row.sourceRef,
          importedAt: new Date(),
        },
      });
    }
  }
  const upserted = payload.length;
  await writeAudit(actor, "IMPORT", "RemarisItemSale", actor.companyId, `Uvoz prodaje artikala: ${lineCount} stavki, ${upserted} dnevnih zbrojeva`);
  return {
    lines: lineCount,
    upserted,
    articles: articleIds.size,
    replacePeriod,
    dates,
    objects,
  };
}

export async function importItemSalesJson(actor: CurrentUser, body: unknown) {
  if (!canManageCompany(actor.role)) throw new FoodCostError(FOOD_COST_IMPORT_FORBIDDEN);
  const parsed = parseItemSalesImport(body);
  if (!parsed.ok) throw new FoodCostError(parsed.error);
  return persistItemSales(actor, parsed.rows, parsed.replacePeriod, parsed.sourceRef, parsed.lines.length);
}

export async function importItemSalesFile(actor: CurrentUser, input: { fileName: string; bytes: Buffer; sourceRef?: string; replacePeriod?: boolean }) {
  if (!canManageCompany(actor.role)) throw new FoodCostError(FOOD_COST_IMPORT_FORBIDDEN);
  const lower = input.fileName.toLowerCase();
  const rows = lower.endsWith(".xlsx") || (input.bytes[0] === 0x50 && input.bytes[1] === 0x4b)
    ? readXlsxBestSheet(input.bytes, [ITEM_SALES_SHEET, "Podaci o stavkama racuna"], ["lokal", "artikl", "koli"])
    : readSpreadsheetRows(input.bytes, input.fileName);
  const parsed = rowsToItemSaleLines(rows, { source: "REMARIS_XLSX", sourceRef: input.sourceRef ?? input.fileName });
  if (!parsed.ok) throw new FoodCostError(parsed.error);
  return persistItemSales(actor, aggregateItemSales(parsed.lines), input.replacePeriod !== false, input.sourceRef ?? input.fileName, parsed.lines.length);
}

export async function loadItemSalesBoard(actor: CurrentUser, filter: { from?: string; to?: string; locationId?: string | null }) {
  assertReader(actor);
  const from = filter.from && parseFlexibleDate(filter.from) ? filter.from : null;
  const to = filter.to && parseFlexibleDate(filter.to) ? filter.to : null;
  const sales = await prisma.remarisItemSale.findMany({
    where: {
      companyId: actor.companyId,
      ...(from || to ? { date: { ...(from ? { gte: utcDate(from) } : {}), ...(to ? { lte: utcDate(to) } : {}) } } : {}),
      ...(filter.locationId ? { locationId: filter.locationId } : {}),
    },
    orderBy: [{ date: "desc" }, { objectName: "asc" }, { articleName: "asc" }],
    take: 500,
  });
  const [articles, maps, recipes, locations] = await Promise.all([
    prisma.remarisArticle.findMany({ where: { companyId: actor.companyId }, orderBy: { name: "asc" } }),
    prisma.remarisArticleMap.findMany({
      where: { companyId: actor.companyId },
      include: { recipe: { select: { id: true, name: true } }, brand: { select: { name: true } } },
      orderBy: { articleName: "asc" },
    }),
    prisma.recipe.findMany({ where: { companyId: actor.companyId, kind: "DISH", isActive: true }, select: { id: true, name: true, brandId: true }, orderBy: { name: "asc" } }),
    prisma.location.findMany({ where: { companyId: actor.companyId, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return {
    canImport: canManageCompany(actor.role),
    locations,
    recipes,
    sales: sales.map((row) => ({
      id: row.id,
      date: isoDate(row.date),
      objectName: row.objectName,
      articleCode: row.articleCode,
      articleName: row.articleName,
      salesGroup: row.salesGroup,
      paymentType: row.paymentType,
      quantity: decimal(row.quantity),
      netAmount: decimal(row.netAmount),
      grossAmount: decimal(row.grossAmount),
      vatRatePct: decimal(row.vatRatePct),
    })),
    articles: articles.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      salesGroup: row.salesGroup,
      taxGroup: row.taxGroup,
      lastPriceGross: row.lastPriceGross === null ? null : decimal(row.lastPriceGross),
      lastPriceNet: row.lastPriceNet === null ? null : decimal(row.lastPriceNet),
      vatRatePct: decimal(row.vatRatePct),
    })),
    maps: maps.map((row) => ({
      id: row.id,
      articleCode: row.articleCode,
      articleName: row.articleName,
      recipeId: row.recipeId,
      recipeName: row.recipe?.name ?? null,
      brandName: row.brand?.name ?? null,
    })),
    totals: {
      quantity: roundMoney(sales.reduce((sum, row) => sum + decimal(row.quantity), 0)),
      net: roundMoney(sales.reduce((sum, row) => sum + decimal(row.netAmount), 0)),
    },
  };
}

export async function saveArticleMap(actor: CurrentUser, input: Record<string, unknown>) {
  assertReader(actor);
  const articleCode = String(input.articleCode ?? "").trim();
  const articleName = String(input.articleName ?? "").trim();
  if (!articleCode && !articleName) throw new FoodCostError("Artikl je obavezan.");
  const recipeId = typeof input.recipeId === "string" && input.recipeId.trim() ? input.recipeId.trim() : null;
  const brandId = typeof input.brandId === "string" && input.brandId.trim() ? input.brandId.trim() : null;
  if (recipeId) {
    const recipe = await prisma.recipe.findFirst({ where: { id: recipeId, companyId: actor.companyId } });
    if (!recipe) throw new FoodCostError("Receptura nije pronađena.");
  }
  const key = articleKey(articleName || articleCode, articleCode);
  const article = articleCode
    ? await prisma.remarisArticle.findFirst({ where: { companyId: actor.companyId, code: articleCode } })
    : null;
  const saved = await prisma.remarisArticleMap.upsert({
    where: { companyId_articleKey: { companyId: actor.companyId, articleKey: key } },
    create: {
      companyId: actor.companyId,
      articleId: article?.id ?? null,
      articleName: articleName || article?.name || articleCode,
      articleCode,
      articleKey: key,
      recipeId,
      brandId,
    },
    update: { recipeId, brandId, articleName: articleName || undefined, articleId: article?.id ?? undefined },
  });
  await writeAudit(actor, "UPSERT", "RemarisArticleMap", saved.id, `Mapiran Remaris artikl „${saved.articleName}”`);
  return saved.id;
}

async function articlePriceMap(companyId: string) {
  const lines = await prisma.purchaseLine.findMany({
    where: { companyId },
    select: { articleKey: true, articleName: true, unitPriceNet: true, documentDate: true, supplierName: true, importedAt: true },
    orderBy: [{ documentDate: "desc" }, { importedAt: "desc" }],
  });
  const prices = new Map<string, number[]>();
  const latest = new Map<string, (typeof lines)[number]>();
  for (const line of lines) {
    const list = prices.get(line.articleKey) ?? [];
    list.push(decimal(line.unitPriceNet));
    prices.set(line.articleKey, list);
    if (!latest.has(line.articleKey)) latest.set(line.articleKey, line);
  }
  return { lines, prices, latest };
}

async function syncGenericFlags(companyId: string) {
  const { prices } = await articlePriceMap(companyId);
  const ingredients = await prisma.foodIngredient.findMany({ where: { companyId } });
  for (const item of ingredients) {
    if (item.genericLocked) continue;
    const generic = detectGenericArticle({
      name: item.name,
      prices: prices.get(item.nameKey) ?? [],
      genericLocked: item.genericLocked,
      genericArticle: item.genericArticle,
    });
    if (generic !== item.genericArticle) {
      await prisma.foodIngredient.update({ where: { id: item.id }, data: { genericArticle: generic } });
    }
  }
}

async function refreshIngredientPrices(companyId: string) {
  const { prices, latest } = await articlePriceMap(companyId);
  for (const line of latest.values()) {
    const existing = await prisma.foodIngredient.findUnique({
      where: { companyId_nameKey: { companyId, nameKey: line.articleKey } },
    });
    const generic = detectGenericArticle({
      name: line.articleName,
      prices: prices.get(line.articleKey) ?? [],
      genericLocked: existing?.genericLocked,
      genericArticle: existing?.genericArticle,
    });
    if (!existing) {
      await prisma.foodIngredient.create({
        data: {
          companyId,
          name: line.articleName,
          nameKey: line.articleKey,
          unit: inferUnit(line.articleName),
          groupName: inferGroup(line.articleName),
          currentNetPrice: generic ? "0.0000" : money4(decimal(line.unitPriceNet)),
          priceSource: "PRIMKA",
          lastPurchasePrice: money4(decimal(line.unitPriceNet)),
          lastPurchaseDate: line.documentDate,
          lastPurchaseSupplier: line.supplierName,
          genericArticle: generic,
        },
      });
      continue;
    }
    await prisma.foodIngredient.update({
      where: { id: existing.id },
      data: {
        lastPurchasePrice: money4(decimal(line.unitPriceNet)),
        lastPurchaseDate: line.documentDate,
        lastPurchaseSupplier: line.supplierName,
        ...(existing.genericLocked ? {} : { genericArticle: generic }),
        ...(existing.priceLocked || generic ? {} : { currentNetPrice: money4(decimal(line.unitPriceNet)), priceSource: "PRIMKA" }),
      },
    });
  }
}

async function persistPurchaseLines(actor: CurrentUser, lines: ParsedPurchaseLine[]) {
  const payload = lines.map((line) => ({
    companyId: actor.companyId,
    warehouse: line.warehouse,
    documentDate: utcDate(line.documentDate),
    documentNumber: line.documentNumber,
    supplierOib: line.supplierOib,
    supplierName: line.supplierName,
    supplierKey: line.supplierKey,
    articleName: line.articleName,
    articleKey: line.articleKey,
    unitPriceNet: money4(line.unitPriceNet),
    quantity: line.quantity.toFixed(4),
    discountAmount: money2(line.discountAmount),
    lineTotalNet: money2(line.lineTotalNet),
    lineIndex: line.lineIndex,
    paymentMethod: line.paymentMethod,
    invoiceNumber: line.invoiceNumber,
    createdById: actor.id,
    updatedAt: new Date(),
  }));
  const created = await prisma.purchaseLine.createMany({ data: payload, skipDuplicates: true });
  if (created.count < payload.length) {
    for (const line of payload) {
      await prisma.purchaseLine.upsert({
        where: {
          companyId_warehouse_documentDate_documentNumber_supplierKey_lineIndex: {
            companyId: line.companyId,
            warehouse: line.warehouse,
            documentDate: line.documentDate,
            documentNumber: line.documentNumber,
            supplierKey: line.supplierKey,
            lineIndex: line.lineIndex,
          },
        },
        create: line,
        update: {
          supplierName: line.supplierName,
          supplierOib: line.supplierOib,
          articleName: line.articleName,
          articleKey: line.articleKey,
          unitPriceNet: line.unitPriceNet,
          quantity: line.quantity,
          discountAmount: line.discountAmount,
          lineTotalNet: line.lineTotalNet,
          paymentMethod: line.paymentMethod,
          invoiceNumber: line.invoiceNumber,
          importedAt: new Date(),
        },
      });
    }
  }
  const upserted = payload.length;
  await refreshIngredientPrices(actor.companyId);
  await writeAudit(actor, "IMPORT", "PurchaseLine", actor.companyId, `Uvoz stavki primki: ${upserted} redaka`);
  return { upserted };
}

export async function importPurchaseLinesJson(actor: CurrentUser, body: unknown) {
  if (!canManageSupplierSpending(actor.role)) throw new FoodCostError(PURCHASE_LINE_IMPORT_FORBIDDEN);
  const parsed = parsePurchaseLinesImport(body);
  if (!parsed.ok) throw new FoodCostError(parsed.error);
  return persistPurchaseLines(actor, parsed.lines);
}

export async function importPurchaseLinesFile(actor: CurrentUser, input: { fileName: string; bytes: Buffer }) {
  if (!canManageSupplierSpending(actor.role)) throw new FoodCostError(PURCHASE_LINE_IMPORT_FORBIDDEN);
  const lower = input.fileName.toLowerCase();
  const rows = lower.endsWith(".xlsx") || (input.bytes[0] === 0x50 && input.bytes[1] === 0x4b)
    ? readXlsxBestSheet(input.bytes, [PRIMKE_LINES_SHEET, "Podaci o stavkama primki"], ["artikl", "nabavna"])
    : readSpreadsheetRows(input.bytes, input.fileName);
  const parsed = rowsToPurchaseLines(rows);
  if (!parsed.ok) throw new FoodCostError(parsed.error);
  return persistPurchaseLines(actor, parsed.lines);
}

export async function loadSupplierPricesBoard(actor: CurrentUser, filter: { article?: string; supplier?: string; showGeneric?: boolean }) {
  assertReader(actor);
  await syncGenericFlags(actor.companyId);
  const settings = await ensureSettings(actor.companyId);
  const article = filter.article?.trim() ?? "";
  const supplier = filter.supplier?.trim() ?? "";
  const showGeneric = Boolean(filter.showGeneric);
  const [lines, ingredients] = await Promise.all([
    prisma.purchaseLine.findMany({
      where: {
        companyId: actor.companyId,
        ...(article ? { articleName: { contains: article, mode: "insensitive" } } : {}),
        ...(supplier ? { supplierName: { contains: supplier, mode: "insensitive" } } : {}),
      },
      orderBy: [{ documentDate: "desc" }, { articleName: "asc" }],
    }),
    prisma.foodIngredient.findMany({ where: { companyId: actor.companyId } }),
  ]);
  const genericByKey = new Map(ingredients.map((item) => [item.nameKey, item]));
  const historyMap = new Map<string, typeof lines>();
  for (const line of lines) {
    const key = `${line.articleKey}|${line.supplierKey}`;
    const list = historyMap.get(key) ?? [];
    list.push(line);
    historyMap.set(key, list);
  }
  const alerts: {
    articleName: string;
    supplierName: string;
    previous: number;
    current: number;
    changePct: number;
    date: string;
    recentQuantity: number;
    impactEur: number;
    genericArticle: boolean;
    ingredientId: string | null;
  }[] = [];
  for (const group of historyMap.values()) {
    const sample = group[0]!;
    const ingredient = genericByKey.get(sample.articleKey);
    const generic = ingredient?.genericArticle ?? detectGenericArticle({
      name: sample.articleName,
      prices: group.map((line) => decimal(line.unitPriceNet)),
    });
    if (generic && !showGeneric) continue;
    const alert = buildSupplierPriceAlert(
      group.map((line) => ({ date: isoDate(line.documentDate), price: decimal(line.unitPriceNet), quantity: decimal(line.quantity) })),
      settings.priceAlertPct,
    );
    if (!alert) continue;
    alerts.push({
      articleName: sample.articleName,
      supplierName: sample.supplierName,
      previous: alert.previous,
      current: alert.current,
      changePct: alert.changePct,
      date: alert.date,
      recentQuantity: alert.recentQuantity,
      impactEur: alert.impactEur,
      genericArticle: generic,
      ingredientId: ingredient?.id ?? null,
    });
  }
  const byArticle = new Map<string, { articleName: string; genericArticle: boolean; ingredientId: string | null; suppliers: { supplierName: string; lastPrice: number; lastDate: string }[] }>();
  for (const line of lines) {
    const ingredient = genericByKey.get(line.articleKey);
    const current = byArticle.get(line.articleKey) ?? {
      articleName: line.articleName,
      genericArticle: ingredient?.genericArticle ?? false,
      ingredientId: ingredient?.id ?? null,
      suppliers: [],
    };
    if (!current.suppliers.some((row) => row.supplierName === line.supplierName)) {
      current.suppliers.push({ supplierName: line.supplierName, lastPrice: decimal(line.unitPriceNet), lastDate: isoDate(line.documentDate) });
    }
    byArticle.set(line.articleKey, current);
  }
  return {
    settings,
    canImport: canManageSupplierSpending(actor.role),
    showGeneric,
    lines: lines.slice(0, 800).map((line) => ({
      id: line.id,
      date: isoDate(line.documentDate),
      warehouse: line.warehouse,
      documentNumber: line.documentNumber,
      supplierName: line.supplierName,
      articleName: line.articleName,
      unitPriceNet: decimal(line.unitPriceNet),
      quantity: decimal(line.quantity),
      discountAmount: decimal(line.discountAmount),
      lineTotalNet: decimal(line.lineTotalNet),
    })),
    alerts: alerts.sort((a, b) => b.impactEur - a.impactEur),
    articles: [...byArticle.values()].sort((a, b) => a.articleName.localeCompare(b.articleName, "hr")),
    comparisons: [...byArticle.values()].filter((row) => row.suppliers.length > 1),
  };
}

function inPeriod(date: string, from: string, to: string) {
  return date >= from && date <= to;
}

export async function loadFoodCostReport(actor: CurrentUser, input: {
  grain: "week" | "month";
  date: string;
  locationId?: string | null;
  brandId?: string | null;
}) {
  assertReader(actor);
  const settings = await ensureSettings(actor.companyId);
  const range = input.grain === "month"
    ? monthRange(Number(input.date.slice(0, 4)), Number(input.date.slice(5, 7)))
    : weekRange(input.date);
  if (!range) throw new FoodCostError("Razdoblje nije ispravno.");
  const locationId = input.locationId?.trim() || null;
  const { recipeMap, ingredientMap, ingredients } = await loadRecipeGraph(actor.companyId);
  const [sales, maps, spends, purchaseLines, stocktakes, locations, brands] = await Promise.all([
    prisma.remarisItemSale.findMany({
      where: {
        companyId: actor.companyId,
        date: { gte: utcDate(range.from), lte: utcDate(range.to) },
        ...(locationId ? { locationId } : {}),
      },
    }),
    prisma.remarisArticleMap.findMany({ where: { companyId: actor.companyId } }),
    prisma.remarisSupplierSpend.findMany({
      where: { companyId: actor.companyId, entryDate: { gte: utcDate(range.from), lte: utcDate(range.to) } },
    }),
    prisma.purchaseLine.findMany({
      where: { companyId: actor.companyId, documentDate: { gte: utcDate(range.from), lte: utcDate(range.to) } },
    }),
    prisma.stocktake.findMany({
      where: {
        companyId: actor.companyId,
        status: "FINALIZED",
        finalizedAt: { lte: new Date(`${range.to}T23:59:59.000Z`) },
        ...(locationId ? { locationId } : {}),
      },
      include: { lines: { include: { item: { select: { name: true, lastUnitPriceCents: true, category: true } } } } },
      orderBy: { finalizedAt: "asc" },
    }),
    prisma.location.findMany({ where: { companyId: actor.companyId, isActive: true }, select: { id: true, name: true } }),
    prisma.woltBrand.findMany({ where: { companyId: actor.companyId }, select: { id: true, name: true } }),
  ]);

  const mapByKey = new Map(maps.map((row) => [row.articleKey, row]));
  const mapByCode = new Map(maps.filter((row) => row.articleCode).map((row) => [row.articleCode, row]));
  let theoreticalCost = 0;
  let salesNet = 0;
  let mappedQty = 0;
  let unmappedQty = 0;
  const theoreticalByGroup = new Map<string, number>();
  const recipesById = new Map((await prisma.recipe.findMany({ where: { companyId: actor.companyId }, select: { id: true, brandId: true } })).map((row) => [row.id, row]));

  for (const sale of sales) {
    if (input.brandId) {
      const mapped = mapByCode.get(sale.articleCode) ?? mapByKey.get(sale.articleKey);
      const recipe = mapped?.recipeId ? recipesById.get(mapped.recipeId) : null;
      const brandId = mapped?.brandId ?? recipe?.brandId ?? null;
      if (brandId !== input.brandId) continue;
    }
    salesNet = roundMoney(salesNet + decimal(sale.netAmount));
    const mapped = mapByCode.get(sale.articleCode) ?? mapByKey.get(sale.articleKey);
    if (!mapped?.recipeId || !recipeMap.has(mapped.recipeId)) {
      unmappedQty += decimal(sale.quantity);
      continue;
    }
    mappedQty += decimal(sale.quantity);
    const cost = computeRecipeCost(mapped.recipeId, recipeMap, ingredientMap, settings.targetFoodCostPct);
    theoreticalCost = roundMoney(theoreticalCost + cost.portionCost * decimal(sale.quantity));
    const exploded = explodeRecipeIngredients(mapped.recipeId, recipeMap, decimal(sale.quantity));
    for (const [ingredientId, qty] of exploded) {
      const ingredient = ingredientMap.get(ingredientId);
      const group = ingredient?.groupName ?? "Ostalo";
      theoreticalByGroup.set(group, roundMoney((theoreticalByGroup.get(group) ?? 0) + qty * (ingredient?.currentNetPrice ?? 0)));
    }
  }

  const purchasesNet = locationId
    ? roundMoney(purchaseLines.reduce((sum, line) => sum + decimal(line.lineTotalNet), 0))
    : roundMoney(spends.reduce((sum, row) => sum + decimal(row.netAmount), 0) || purchaseLines.reduce((sum, line) => sum + decimal(line.lineTotalNet), 0));

  const stockValue = (take: (typeof stocktakes)[number] | undefined) => {
    if (!take) return 0;
    return take.lines.reduce((sum, line) => {
      const qty = line.countedQuantity === null ? 0 : decimal(line.countedQuantity);
      const ingredient = ingredients.find((item) => foldKey(item.name) === foldKey(line.item.name));
      const price = ingredient ? decimal(ingredient.currentNetPrice) : (line.item.lastUnitPriceCents ?? 0) / 100;
      return sum + qty * price;
    }, 0);
  };
  const opening = [...stocktakes].reverse().find((take) => take.finalizedAt && isoDate(take.finalizedAt) < range.from)
    ?? stocktakes.find((take) => take.finalizedAt && isoDate(take.finalizedAt) <= range.from);
  const closing = [...stocktakes].reverse().find((take) => take.finalizedAt && isoDate(take.finalizedAt) <= range.to);
  const hasStock = Boolean(opening && closing && opening.id !== closing.id);
  const stockChange = hasStock ? roundMoney(stockValue(opening) - stockValue(closing)) : 0;
  let wasteNet = 0;
  try {
    const { wasteNetForRange } = await import("@/lib/waste");
    wasteNet = await wasteNetForRange(actor.companyId, range.from, range.to, locationId);
  } catch (error) {
    if (!isMissingRelation(error)) throw error;
  }
  const actualCost = roundMoney(purchasesNet + stockChange);

  const actualByGroup = new Map<string, number>();
  if (purchaseLines.length > 0) {
    for (const line of purchaseLines) {
      const ingredient = ingredients.find((item) => item.nameKey === line.articleKey);
      const group = ingredient?.groupName ?? inferGroup(line.articleName);
      actualByGroup.set(group, roundMoney((actualByGroup.get(group) ?? 0) + decimal(line.lineTotalNet)));
    }
  }

  const groups = [...new Set([...theoreticalByGroup.keys(), ...actualByGroup.keys()])].sort((a, b) => a.localeCompare(b, "hr"));
  const theoreticalPct = salesNet ? roundMoney((theoreticalCost / salesNet) * 100) : null;
  const actualPct = salesNet ? roundMoney((actualCost / salesNet) * 100) : null;
  return {
    settings,
    grain: input.grain,
    from: range.from,
    to: range.to,
    locationId,
    brandId: input.brandId ?? null,
    locations,
    brands,
    salesNet,
    theoreticalCost,
    actualCost,
    purchasesNet,
    stockChange,
    hasStock,
    wasteNet,
    unexplainedVarianceEur: roundMoney(actualCost - theoreticalCost - (hasStock ? 0 : wasteNet)),
    varianceEur: roundMoney(actualCost - theoreticalCost),
    theoreticalPct,
    actualPct,
    variancePp: variancePctPoints(actualPct, theoreticalPct),
    mappedQty,
    unmappedQty,
    hasData: sales.length > 0 || purchasesNet > 0,
    groups: groups.map((group) => {
      const theoretical = theoreticalByGroup.get(group) ?? 0;
      const actual = actualByGroup.get(group) ?? 0;
      return { group, theoretical, actual, variance: roundMoney(actual - theoretical) };
    }),
  };
}

export async function loadWeeklyFoodCostCards(actor: CurrentUser, input: { from: string; to: string; locationId: string | null }) {
  try {
    const report = await loadFoodCostReport(actor, { grain: "week", date: input.from, locationId: input.locationId });
    if (!report.hasData) return null;
    if (report.from !== input.from || report.to !== input.to) {
      const ranged = await loadFoodCostReport(actor, { grain: "week", date: input.from, locationId: input.locationId });
      return ranged.hasData ? ranged : null;
    }
    return report;
  } catch (error) {
    if (isMissingRelation(error)) return null;
    throw error;
  }
}

export async function exportRecipes(actor: CurrentUser) {
  const board = await loadRecipesBoard(actor);
  const bytes = buildXlsx([
    {
      name: "Recepture bez PDV-a",
      rows: [
        ["Naziv", "Vrsta", "Brend", "Trošak porcije bez PDV-a (€)", "Prodajna neto bez PDV-a (€)", "Marža (€)", "Food cost (%)", "Cilj (%)", "Iznad cilja"],
        ...board.recipes.map((row) => [row.name, row.kind, row.brandName, row.portionCost, row.sellingPriceNet ?? "", row.margin ?? "", row.foodCostPct ?? "", row.targetFoodCostPct, row.overTarget ? "da" : "ne"]),
      ],
    },
    {
      name: "Namirnice",
      rows: [
        ["Naziv", "Jedinica", "Grupa", "Cijena bez PDV-a (€)", "Izvor", "Zaključana"],
        ...board.ingredients.map((row) => [row.name, row.unit, row.groupName, row.currentNetPrice, row.priceSource, row.priceLocked ? "da" : "ne"]),
      ],
    },
  ]);
  return { bytes, fileName: "recepture-bez-pdv.xlsx" };
}

export async function exportItemSales(actor: CurrentUser) {
  const board = await loadItemSalesBoard(actor, {});
  const bytes = buildXlsx([{
    name: "Prodaja artikala",
    rows: [
      ["Datum", "Lokal", "Šifra", "Artikl", "Prodajna grupa", "Plaćanje", "Količina", "Neto bez PDV-a (€)", "Bruto (€)", "PDV %"],
      ...board.sales.map((row) => [row.date, row.objectName, row.articleCode, row.articleName, row.salesGroup, row.paymentType, row.quantity, row.netAmount, row.grossAmount, row.vatRatePct]),
    ],
  }]);
  return { bytes, fileName: "prodaja-artikala.xlsx" };
}

export async function exportFoodCost(actor: CurrentUser, input: { grain: "week" | "month"; date: string; locationId?: string | null; brandId?: string | null }) {
  const report = await loadFoodCostReport(actor, input);
  const bytes = buildXlsx([
    {
      name: "Food cost bez PDV-a",
      rows: [
        ["Od", report.from],
        ["Do", report.to],
        ["Prodaja neto bez PDV-a (€)", report.salesNet],
        ["Teoretski trošak (€)", report.theoreticalCost],
        ["Stvarni trošak (€)", report.actualCost],
        ["Nabava neto (€)", report.purchasesNet],
        ["Promjena zalihe (€)", report.stockChange],
        ["Odstupanje (€)", report.varianceEur],
        ["Teoretski food cost (%)", report.theoreticalPct ?? ""],
        ["Stvarni food cost (%)", report.actualPct ?? ""],
        ["Odstupanje (p.p.)", report.variancePp ?? ""],
      ],
    },
    {
      name: "Po grupama",
      rows: [
        ["Grupa", "Teoretski (€)", "Stvarni (€)", "Odstupanje (€)"],
        ...report.groups.map((row) => [row.group, row.theoretical, row.actual, row.variance]),
      ],
    },
  ]);
  return { bytes, fileName: `food-cost-${report.from}-${report.to}.xlsx` };
}

export async function exportSupplierPrices(actor: CurrentUser) {
  const board = await loadSupplierPricesBoard(actor, { showGeneric: true });
  const bytes = buildXlsx([
    {
      name: "Cijene bez PDV-a",
      rows: [
        ["Datum", "Skladište", "Dokument", "Dobavljač", "Artikl", "Cijena bez PDV-a (€)", "Količina", "Rabat (€)", "Ukupno bez PDV-a (€)"],
        ...board.lines.map((row) => [row.date, row.warehouse, row.documentNumber, row.supplierName, row.articleName, row.unitPriceNet, row.quantity, row.discountAmount, row.lineTotalNet]),
      ],
    },
    {
      name: "Upozorenja",
      rows: [
        ["Datum", "Artikl", "Dobavljač", "Medijan 90 dana (€)", "Zadnja (€)", "Promjena (%)", "Količina 90 dana", "Učinak (€)", "Generički"],
        ...board.alerts.map((row) => [row.date, row.articleName, row.supplierName, row.previous, row.current, row.changePct, row.recentQuantity, row.impactEur, row.genericArticle ? "da" : "ne"]),
      ],
    },
  ]);
  return { bytes, fileName: "cijene-dobavljaca-bez-pdv.xlsx" };
}

export { inPeriod };
