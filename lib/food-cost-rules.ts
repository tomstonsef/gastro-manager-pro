import { addIsoDays, mondayOf } from "@/lib/ops-rules";
import { formatEur, formatIsoHr } from "@/lib/wolt-rules";

export { formatEur, formatIsoHr };

export const FOOD_COST_UNAUTH = "Prijava je obavezna.";
export const FOOD_COST_FORBIDDEN = "Nemate ovlast za food cost i recepture.";
export const FOOD_COST_IMPORT_FORBIDDEN = "Uvoz prodaje artikala rade vlasnik i administrator.";
export const PURCHASE_LINE_IMPORT_FORBIDDEN = "Uvoz stavki primki rade vlasnik, administrator i voditelj.";
export const FOOD_COST_MAX_BYTES = 8 * 1024 * 1024;
export const ITEM_SALES_MAX_ROWS = 40000;
export const PURCHASE_LINE_MAX_ROWS = 20000;
export const ITEM_SALES_SHEET = "Podaci o stavkama računa";
export const DEFAULT_TARGET_FOOD_COST_PCT = 30;
export const DEFAULT_PRICE_ALERT_PCT = 5;
export const GENERIC_CV_THRESHOLD = 0.4;
export const PRICE_BASELINE_DAYS = 90;
export const GENERIC_ARTICLE_STEMS = [
  "povrce", "povrće", "voce", "voće", "meso", "pecivo", "mlijecni", "mliječni", "perad", "svinjetina",
  "govedina", "riba", "sir", "zacini", "začini", "umaci", "namazi", "slatki dodaci", "zitarice", "žitarice",
  "sjemenke", "brasno", "brašno", "preradeno", "prerađeno", "rakovi", "glavonosci", "suhomesnati",
  "alkohol kuhinja", "jaja", "mljeveno", "janjetina", "skoljke", "školjke", "tjestenina", "njoke",
  "riza", "riža", "palenta", "slag", "šlag", "tartufata", "kava", "mlijeko", "caj", "čaj",
  "maslinovo ulje", "sokovi", "prirodni sokovi", "gazirani sok", "likeri", "sirupi",
] as const;
export const DEFAULT_FOOD_VAT_PCT = 13;
export const DEFAULT_DRINK_VAT_PCT = 25;
export const PRIMKE_LINES_SHEET = "Podaci o stavkama primki";

export const RECIPE_KINDS = ["DISH", "SUBRECIPE"] as const;
export type RecipeKindName = (typeof RECIPE_KINDS)[number];

export type FoodCostSettingsView = {
  targetFoodCostPct: number;
  priceAlertPct: number;
  defaultFoodVatPct: number;
  defaultDrinkVatPct: number;
};

export type IngredientCostInput = {
  id: string;
  name: string;
  unit: string;
  groupName: string;
  currentNetPrice: number;
};

export type RecipeLineCostInput = {
  ingredientId: string | null;
  subRecipeId: string | null;
  quantity: number;
  wastePct: number | null;
};

export type RecipeCostInput = {
  id: string;
  name: string;
  kind: RecipeKindName;
  yieldQty: number;
  wastePct: number;
  vatRatePct: number;
  sellingPriceGross: number | null;
  sellingPriceNet: number | null;
  targetFoodCostPct: number | null;
  lines: RecipeLineCostInput[];
};

export type RecipeCostResult = {
  batchCost: number;
  portionCost: number;
  sellingPriceNet: number | null;
  margin: number | null;
  marginPct: number | null;
  foodCostPct: number | null;
  overTarget: boolean;
};

export type ParsedItemSaleLine = {
  date: string;
  objectName: string;
  locationId: string | null;
  articleName: string;
  articleCode: string;
  articleKey: string;
  salesGroup: string;
  taxGroup: string;
  paymentType: string;
  quantity: number;
  netAmount: number;
  grossAmount: number;
  unitPriceGross: number | null;
  vatRatePct: number;
  source: string;
  sourceRef: string;
};

export type AggregatedItemSale = ParsedItemSaleLine & {
  lineCount: number;
};

export type ParsedPurchaseLine = {
  warehouse: string;
  documentDate: string;
  documentNumber: string;
  supplierOib: string;
  supplierName: string;
  supplierKey: string;
  articleName: string;
  articleKey: string;
  unitPriceNet: number;
  quantity: number;
  discountAmount: number;
  lineTotalNet: number;
  lineIndex: number;
  paymentMethod: string | null;
  invoiceNumber: string | null;
};

export function foldKey(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("hr-HR");
}

export function articleKey(name: string, code: string): string {
  const foldedCode = foldKey(code);
  if (foldedCode) return `code:${foldedCode}`;
  return `name:${foldKey(name)}`;
}

export function supplierKey(oib: string, name: string): string {
  const digits = oib.replace(/\D/g, "");
  if (digits.length >= 8) return `oib:${digits}`;
  return `name:${foldKey(name)}`;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundPrice(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

export function roundQty(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function parseMoney(value: unknown): number | null {
  const precise = parseAmount(value);
  return precise === null ? null : roundMoney(precise);
}

export function parseAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s/g, "").replace("€", "");
  if (!trimmed) return null;
  const normalized = trimmed.includes(",") && trimmed.includes(".")
    ? trimmed.replace(/\./g, "").replace(",", ".")
    : trimmed.replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parsePrice(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return roundPrice(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s/g, "").replace("€", "");
  if (!trimmed) return null;
  const normalized = trimmed.includes(",") && trimmed.includes(".")
    ? trimmed.replace(/\./g, "").replace(",", ".")
    : trimmed.replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? roundPrice(parsed) : null;
}

export function parseQty(value: unknown): number | null {
  const price = parsePrice(value);
  return price;
}

export function excelSerialToIso(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 20000 || serial > 80000) return null;
  const utc = Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000;
  return new Date(utc).toISOString().slice(0, 10);
}

export function parseFlexibleDate(value: unknown): string | null {
  if (typeof value === "number") return excelSerialToIso(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const hr = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\.?$/);
  if (hr) {
    const day = hr[1]!.padStart(2, "0");
    const month = hr[2]!.padStart(2, "0");
    return `${hr[3]}-${month}-${day}`;
  }
  if (/^\d+(\.\d+)?$/.test(trimmed)) return excelSerialToIso(Number(trimmed));
  return null;
}

export function utcDate(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

export function isoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function netFromGross(gross: number, vatRatePct: number): number {
  const rate = vatRatePct / 100;
  if (rate <= -1) return roundPrice(gross);
  return roundPrice(gross / (1 + rate));
}

export function grossFromNet(net: number, vatRatePct: number): number {
  return roundMoney(net * (1 + vatRatePct / 100));
}

export function looksLikeDrink(name: string): boolean {
  const folded = foldKey(name);
  return /(pivo|vino|sok|kava|čaj|caj|alkohol|koktel|cocktail|žest|zest|liker|rakija|cola|juice|beer|wine|šank|sank|piće|pice|napit)/.test(folded);
}

export function vatRateFromGrossNet(gross: number, net: number, taxGroup = "", articleName = ""): number {
  if (net > 0 && gross >= 0) {
    const derived = (gross / net - 1) * 100;
    if (derived >= 27 && derived <= 29.5) return 25;
    if (derived >= 24 && derived <= 26.5) return 25;
    if (derived >= 12 && derived <= 14.5) return 13;
    if (derived >= 4 && derived <= 6.5) return 5;
    if (derived >= -0.4 && derived <= 0.4) return 0;
    if (Number.isFinite(derived) && derived > 0) return roundMoney(derived);
  }
  const group = foldKey(taxGroup);
  if (group.includes("13")) return 13;
  if (group.startsWith("n ") || group.includes("napit") || group.startsWith("p ") || group.includes("piće") || group.includes("pice")) return 25;
  if (group.includes("25")) return 25;
  return looksLikeDrink(`${taxGroup} ${articleName}`) ? DEFAULT_DRINK_VAT_PCT : DEFAULT_FOOD_VAT_PCT;
}

export function foldPaymentType(value: string): string {
  return value.trim().toLocaleLowerCase("hr-HR");
}

export function defaultVatForName(name: string, foodVat: number, drinkVat: number): number {
  return looksLikeDrink(name) ? drinkVat : foodVat;
}

export function inferUnit(articleName: string): string {
  const folded = foldKey(articleName);
  if (/\bkg\b/.test(folded) || folded.endsWith(" kg")) return "kg";
  if (/\blit\b/.test(folded) || /\bl\b/.test(folded) || folded.endsWith(" lit")) return "l";
  if (/\bkom\b/.test(folded) || folded.endsWith(" kom")) return "kom";
  return "kom";
}

export function inferGroup(articleName: string): string {
  const cleaned = articleName.replace(/\b(kg|lit|kom|l)\b/gi, "").trim();
  return cleaned || "Ostalo";
}

export function priceChangePct(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return roundMoney(((current - previous) / Math.abs(previous)) * 100);
}

export function median(values: number[]): number | null {
  const sorted = values.filter((value) => Number.isFinite(value)).slice().sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return roundPrice((sorted[mid - 1]! + sorted[mid]!) / 2);
}

export function coefficientOfVariation(values: number[]): number | null {
  const clean = values.filter((value) => Number.isFinite(value) && value > 0);
  if (clean.length < 5) return null;
  const mean = clean.reduce((sum, value) => sum + value, 0) / clean.length;
  if (!mean) return null;
  const variance = clean.reduce((sum, value) => sum + (value - mean) ** 2, 0) / clean.length;
  return Math.sqrt(variance) / mean;
}

export function rejectPriceOutliers(values: number[]): number[] {
  const clean = values.filter((value) => Number.isFinite(value));
  if (clean.length < 5) return clean;
  const sorted = clean.slice().sort((a, b) => a - b);
  const q1 = sorted[Math.floor((sorted.length - 1) * 0.25)]!;
  const q3 = sorted[Math.floor((sorted.length - 1) * 0.75)]!;
  const iqr = q3 - q1;
  const lo = q1 - 1.5 * iqr;
  const hi = q3 + 1.5 * iqr;
  const kept = clean.filter((value) => value >= lo && value <= hi);
  return kept.length > 0 ? kept : clean;
}

export function looksGenericArticleName(name: string): boolean {
  const folded = foldKey(name).normalize("NFD").replace(/\p{M}/gu, "");
  const withoutUnit = folded.replace(/\b(kg|lit|kom|l)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!withoutUnit) return false;
  if (/\d/.test(withoutUnit)) return false;
  return GENERIC_ARTICLE_STEMS.some((stem) => {
    const needle = stem.normalize("NFD").replace(/\p{M}/gu, "");
    return withoutUnit === needle || withoutUnit.includes(needle);
  });
}

export function detectGenericArticle(input: {
  name: string;
  prices: number[];
  genericLocked?: boolean;
  genericArticle?: boolean;
}): boolean {
  if (input.genericLocked) return Boolean(input.genericArticle);
  if (looksGenericArticleName(input.name)) return true;
  const cv = coefficientOfVariation(input.prices);
  return cv !== null && cv >= GENERIC_CV_THRESHOLD;
}

export type PricePoint = {
  date: string;
  price: number;
  quantity: number;
};

export type PriceAlertDraft = {
  previous: number;
  current: number;
  changePct: number;
  date: string;
  recentQuantity: number;
  impactEur: number;
};

export function buildSupplierPriceAlert(
  points: PricePoint[],
  thresholdPct: number,
  baselineDays = PRICE_BASELINE_DAYS,
): PriceAlertDraft | null {
  if (points.length < 3) return null;
  const ordered = points.slice().sort((a, b) => a.date.localeCompare(b.date));
  const latestDate = ordered[ordered.length - 1]!.date;
  const latestPrices = ordered.filter((point) => point.date === latestDate).map((point) => point.price);
  const current = median(latestPrices);
  if (current === null) return null;
  const windowStart = addIsoDays(latestDate, -baselineDays);
  const baselinePoints = ordered.filter((point) => point.date >= windowStart && point.date < latestDate);
  const baseline = median(rejectPriceOutliers(baselinePoints.map((point) => point.price)));
  if (baseline === null || baseline === 0) return null;
  const changePct = priceChangePct(current, baseline);
  if (changePct === null || Math.abs(changePct) < thresholdPct) return null;
  const recentQuantity = ordered
    .filter((point) => point.date >= windowStart)
    .reduce((sum, point) => sum + point.quantity, 0);
  return {
    previous: baseline,
    current,
    changePct,
    date: latestDate,
    recentQuantity: roundQty(recentQuantity),
    impactEur: roundMoney(Math.abs(current - baseline) * recentQuantity),
  };
}

export function effectiveUnitPrice(unitPrice: number, quantity: number, discount: number, lineTotal: number): number {
  if (quantity > 0 && lineTotal > 0) return roundPrice(lineTotal / quantity);
  if (quantity > 0 && discount > 0) return roundPrice(Math.max(0, unitPrice - discount / quantity));
  return roundPrice(unitPrice);
}

function wasteFactor(lineWaste: number | null, recipeWaste: number): number {
  const pct = lineWaste === null || lineWaste === undefined ? recipeWaste : lineWaste;
  return 1 + Math.max(0, pct) / 100;
}

export function computeRecipeCost(
  recipeId: string,
  recipes: Map<string, RecipeCostInput>,
  ingredients: Map<string, IngredientCostInput>,
  targetDefault: number,
  stack: string[] = [],
): RecipeCostResult {
  const recipe = recipes.get(recipeId);
  if (!recipe) {
    return { batchCost: 0, portionCost: 0, sellingPriceNet: null, margin: null, marginPct: null, foodCostPct: null, overTarget: false };
  }
  if (stack.includes(recipeId)) {
    throw new Error(`Receptura „${recipe.name}” ima kružnu podrecepturu.`);
  }
  let batchCost = 0;
  for (const line of recipe.lines) {
    const factor = wasteFactor(line.wastePct, recipe.wastePct);
    if (line.ingredientId) {
      const ingredient = ingredients.get(line.ingredientId);
      batchCost += line.quantity * (ingredient?.currentNetPrice ?? 0) * factor;
    } else if (line.subRecipeId) {
      const sub = computeRecipeCost(line.subRecipeId, recipes, ingredients, targetDefault, [...stack, recipeId]);
      const subRecipe = recipes.get(line.subRecipeId);
      const yieldQty = subRecipe && subRecipe.yieldQty > 0 ? subRecipe.yieldQty : 1;
      batchCost += line.quantity * (sub.batchCost / yieldQty) * factor;
    }
  }
  batchCost = roundPrice(batchCost);
  const yieldQty = recipe.yieldQty > 0 ? recipe.yieldQty : 1;
  const portionCost = roundPrice(batchCost / yieldQty);
  const sellingPriceNet = recipe.sellingPriceNet !== null
    ? recipe.sellingPriceNet
    : recipe.sellingPriceGross !== null
      ? netFromGross(recipe.sellingPriceGross, recipe.vatRatePct)
      : null;
  const margin = sellingPriceNet === null ? null : roundPrice(sellingPriceNet - portionCost);
  const marginPct = sellingPriceNet && sellingPriceNet !== 0 ? roundMoney((margin! / sellingPriceNet) * 100) : null;
  const foodCostPct = sellingPriceNet && sellingPriceNet !== 0 ? roundMoney((portionCost / sellingPriceNet) * 100) : null;
  const target = recipe.targetFoodCostPct ?? targetDefault;
  return {
    batchCost,
    portionCost,
    sellingPriceNet,
    margin,
    marginPct,
    foodCostPct,
    overTarget: foodCostPct !== null && foodCostPct > target,
  };
}

export function explodeRecipeIngredients(
  recipeId: string,
  recipes: Map<string, RecipeCostInput>,
  portions: number,
  stack: string[] = [],
): Map<string, number> {
  const used = new Map<string, number>();
  const recipe = recipes.get(recipeId);
  if (!recipe) return used;
  if (stack.includes(recipeId)) throw new Error(`Receptura „${recipe.name}” ima kružnu podrecepturu.`);
  const yieldQty = recipe.yieldQty > 0 ? recipe.yieldQty : 1;
  const scale = portions / yieldQty;
  for (const line of recipe.lines) {
    const factor = wasteFactor(line.wastePct, recipe.wastePct);
    const qty = line.quantity * factor * scale;
    if (line.ingredientId) {
      used.set(line.ingredientId, (used.get(line.ingredientId) ?? 0) + qty);
    } else if (line.subRecipeId) {
      const nested = explodeRecipeIngredients(line.subRecipeId, recipes, qty, [...stack, recipeId]);
      for (const [id, value] of nested) used.set(id, (used.get(id) ?? 0) + value);
    }
  }
  return used;
}

function cell(row: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (row[key] !== undefined && row[key] !== null && row[key] !== "") return row[key];
  }
  return undefined;
}

export function parseItemSaleLine(
  raw: Record<string, unknown>,
  index: number,
  batch: { source: string; sourceRef: string },
): { ok: true; line: ParsedItemSaleLine } | { ok: false; error: string } {
  const date = parseFlexibleDate(cell(raw, ["date", "datum", "knjigovodstveniDatum", "Knjigovodstveni datum"]));
  if (!date) return { ok: false, error: `Redak ${index + 1}: datum nije ispravan.` };
  const objectName = String(cell(raw, ["lokal", "Lokal", "objectName", "location"]) ?? "").trim();
  if (!objectName) return { ok: false, error: `Redak ${index + 1}: lokal je obavezan.` };
  const articleName = String(cell(raw, ["articleName", "article", "artikl", "Artikl"]) ?? "").trim();
  const articleCode = String(cell(raw, ["articleCode", "code", "sifra", "šifra", "Šifra"]) ?? "").trim();
  if (!articleName && !articleCode) return { ok: false, error: `Redak ${index + 1}: artikl je obavezan.` };
  const quantity = parseQty(cell(raw, ["quantity", "kolicina", "količina", "Količina", "qty"]));
  if (quantity === null) return { ok: false, error: `Redak ${index + 1}: količina nije ispravna.` };
  const netAmount = parseAmount(cell(raw, ["netAmount", "net", "neto", "ukupnoNeto", "Ukupno neto"]));
  const grossAmount = parseAmount(cell(raw, ["grossAmount", "gross", "bruto", "ukupno", "Ukupno"]));
  if (netAmount === null && grossAmount === null) {
    return { ok: false, error: `Redak ${index + 1}: treba Ukupno neto ili Ukupno. PDV, PNP i Ukupno račun se ne zbrajaju.` };
  }
  const taxGroup = String(cell(raw, ["taxGroup", "oznakaPorezneGrupe", "Oznaka porezne grupe"]) ?? "").trim();
  const salesGroup = String(cell(raw, ["salesGroup", "prodajnaGrupa", "Prodajna grupa"]) ?? "").trim();
  const paymentType = foldPaymentType(String(cell(raw, ["paymentType", "nacinPlacanja", "način plaćanja", "Način plaćanja"]) ?? ""));
  const resolvedNet = netAmount ?? grossAmount!;
  const resolvedGross = grossAmount ?? netAmount!;
  const unitPriceGross = parseAmount(cell(raw, ["unitPriceGross", "cijenaSPopustom", "Cijena s popustom", "cijena", "Cijena"]));
  const locationId = typeof raw.locationId === "string" && raw.locationId.trim() ? raw.locationId.trim() : null;
  const name = articleName || articleCode;
  return {
    ok: true,
    line: {
      date,
      objectName,
      locationId,
      articleName: name,
      articleCode: articleCode || foldKey(name),
      articleKey: articleKey(name, articleCode || foldKey(name)),
      salesGroup,
      taxGroup,
      paymentType,
      quantity,
      netAmount: resolvedNet,
      grossAmount: resolvedGross,
      unitPriceGross,
      vatRatePct: vatRateFromGrossNet(resolvedGross, resolvedNet, taxGroup, name),
      source: typeof raw.source === "string" && raw.source.trim() ? raw.source.trim() : batch.source,
      sourceRef: String(raw.sourceRef ?? batch.sourceRef).trim(),
    },
  };
}

export function aggregateItemSales(lines: ParsedItemSaleLine[]): AggregatedItemSale[] {
  const grouped = new Map<string, AggregatedItemSale>();
  for (const line of lines) {
    const key = `${line.date}|${foldKey(line.objectName)}|${line.articleCode}|${line.paymentType}`;
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, { ...line, lineCount: 1 });
      continue;
    }
    existing.quantity = roundQty(existing.quantity + line.quantity);
    existing.netAmount += line.netAmount;
    existing.grossAmount += line.grossAmount;
    existing.lineCount += 1;
    if (line.articleName) existing.articleName = line.articleName;
    if (line.salesGroup) existing.salesGroup = line.salesGroup;
    if (line.taxGroup) existing.taxGroup = line.taxGroup;
    if (line.unitPriceGross !== null) existing.unitPriceGross = line.unitPriceGross;
    existing.vatRatePct = vatRateFromGrossNet(existing.grossAmount, existing.netAmount, existing.taxGroup, existing.articleName);
  }
  return [...grouped.values()].map((row) => ({
    ...row,
    quantity: roundQty(row.quantity),
    netAmount: roundMoney(row.netAmount),
    grossAmount: roundMoney(row.grossAmount),
  }));
}

export function parseItemSalesImport(body: unknown): {
  ok: true;
  lines: ParsedItemSaleLine[];
  rows: AggregatedItemSale[];
  replacePeriod: boolean;
  sourceRef: string;
} | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "JSON treba polje rows." };
  const input = body as { rows?: unknown; source?: unknown; sourceRef?: unknown; replacePeriod?: unknown };
  if (!Array.isArray(input.rows)) return { ok: false, error: "JSON treba polje rows." };
  if (input.rows.length === 0) return { ok: false, error: "Nema redaka za uvoz." };
  if (input.rows.length > ITEM_SALES_MAX_ROWS) return { ok: false, error: `Najviše ${ITEM_SALES_MAX_ROWS} redaka po zahtjevu. Šaljite mjesečne datoteke ili manje serije.` };
  const batch = {
    source: typeof input.source === "string" && input.source.trim() ? input.source.trim() : "REMARIS_IMPORT",
    sourceRef: typeof input.sourceRef === "string" ? input.sourceRef.trim() : "",
  };
  const lines: ParsedItemSaleLine[] = [];
  for (const [index, raw] of input.rows.entries()) {
    if (!raw || typeof raw !== "object") return { ok: false, error: `Redak ${index + 1} nije objekt.` };
    const parsed = parseItemSaleLine(raw as Record<string, unknown>, index, batch);
    if (!parsed.ok) return parsed;
    lines.push(parsed.line);
  }
  const replacePeriod = input.replacePeriod === undefined ? true : Boolean(input.replacePeriod);
  return { ok: true, lines, rows: aggregateItemSales(lines), replacePeriod, sourceRef: batch.sourceRef };
}

export function rowsToItemSaleLines(
  rows: string[][],
  batch: { source: string; sourceRef: string },
): { ok: true; lines: ParsedItemSaleLine[] } | { ok: false; error: string } {
  if (rows.length < 2) return { ok: false, error: "Datoteka nema stavke računa." };
  const header = rows[0] ?? [];
  const lokalI = headerIndex(header, ["Lokal", "lokal", "objectName"]);
  const dateI = headerIndex(header, ["Knjigovodstveni datum", "datum", "date"]);
  const payI = headerIndex(header, ["Način plaćanja", "Nacin placanja", "paymentType"]);
  const taxI = headerIndex(header, ["Oznaka porezne grupe", "taxGroup"]);
  const codeI = headerIndex(header, ["Šifra", "Sifra", "articleCode"]);
  const nameI = headerIndex(header, ["Artikl", "articleName"]);
  const groupI = headerIndex(header, ["Prodajna grupa", "salesGroup"]);
  const qtyI = headerIndex(header, ["Količina", "Kolicina", "quantity"]);
  const priceI = headerIndex(header, ["Cijena s popustom", "Cijena", "unitPriceGross"]);
  const netI = headerIndex(header, ["Ukupno neto", "netAmount", "neto"]);
  const grossI = headerIndex(header, ["Ukupno", "grossAmount", "bruto"]);
  if (lokalI < 0 || dateI < 0 || qtyI < 0 || (codeI < 0 && nameI < 0) || (netI < 0 && grossI < 0)) {
    return { ok: false, error: "Nedostaju stupci Lokal, Knjigovodstveni datum, Šifra/Artikl, Količina i Ukupno neto ili Ukupno." };
  }
  const lines: ParsedItemSaleLine[] = [];
  for (const [index, row] of rows.slice(1).entries()) {
    if (!row.some((value) => String(value ?? "").trim())) continue;
    const parsed = parseItemSaleLine({
      lokal: row[lokalI],
      date: row[dateI],
      paymentType: payI >= 0 ? row[payI] : "",
      taxGroup: taxI >= 0 ? row[taxI] : "",
      articleCode: codeI >= 0 ? row[codeI] : "",
      articleName: nameI >= 0 ? row[nameI] : "",
      salesGroup: groupI >= 0 ? row[groupI] : "",
      quantity: row[qtyI],
      unitPriceGross: priceI >= 0 ? row[priceI] : "",
      netAmount: netI >= 0 ? row[netI] : "",
      grossAmount: grossI >= 0 ? row[grossI] : "",
    }, index, batch);
    if (!parsed.ok) return parsed;
    lines.push(parsed.line);
  }
  if (lines.length === 0) return { ok: false, error: "Nema ispravnih stavki računa." };
  if (lines.length > ITEM_SALES_MAX_ROWS) return { ok: false, error: `Najviše ${ITEM_SALES_MAX_ROWS} redaka po uvozu.` };
  return { ok: true, lines };
}

function headerIndex(header: string[], aliases: string[]): number {
  const folded = header.map((cell) => foldKey(cell));
  for (const alias of aliases) {
    const index = folded.indexOf(foldKey(alias));
    if (index >= 0) return index;
  }
  return -1;
}

export function rowsToPurchaseLines(rows: string[][]): { ok: true; lines: ParsedPurchaseLine[] } | { ok: false; error: string } {
  if (rows.length < 2) return { ok: false, error: "Datoteka nema stavke primki." };
  const header = rows[0] ?? [];
  const warehouseI = headerIndex(header, ["Skladište", "Skladiste", "warehouse"]);
  const dateI = headerIndex(header, ["Datum temelja", "datum", "documentDate", "date"]);
  const docI = headerIndex(header, ["Oznaka temelja", "documentNumber", "primka"]);
  const oibI = headerIndex(header, ["OIB dobavljača", "OIB dobavljaca", "supplierOib", "oib"]);
  const supplierI = headerIndex(header, ["Dobavljač", "Dobavljac", "supplierName", "supplier"]);
  const articleI = headerIndex(header, ["Artikl", "articleName", "article"]);
  const priceI = headerIndex(header, ["Nabavna cijena", "unitPriceNet", "cijena"]);
  const qtyI = headerIndex(header, ["Količina", "Kolicina", "quantity"]);
  const discountI = headerIndex(header, ["Iznos rabata", "discountAmount", "rabat"]);
  const totalI = headerIndex(header, ["Ukupno", "lineTotalNet", "iznos"]);
  const payI = headerIndex(header, ["Način plaćanja", "Nacin placanja", "paymentMethod"]);
  const invoiceI = headerIndex(header, ["Broj računa", "Broj racuna", "invoiceNumber"]);
  if (dateI < 0 || docI < 0 || supplierI < 0 || articleI < 0 || priceI < 0 || qtyI < 0) {
    return { ok: false, error: "Nedostaju stupci datuma, oznake temelja, dobavljača, artikla, nabavne cijene ili količine." };
  }
  const counters = new Map<string, number>();
  const lines: ParsedPurchaseLine[] = [];
  for (const row of rows.slice(1)) {
    if (!row.some((cell) => String(cell ?? "").trim())) continue;
    const documentDate = parseFlexibleDate(row[dateI]);
    const documentNumber = String(row[docI] ?? "").trim();
    const supplierName = String(row[supplierI] ?? "").trim();
    const articleName = String(row[articleI] ?? "").trim();
    if (!documentDate || !documentNumber || !supplierName || !articleName) continue;
    const warehouse = warehouseI >= 0 ? String(row[warehouseI] ?? "").trim() : "";
    const supplierOib = oibI >= 0 ? String(row[oibI] ?? "").trim() : "";
    const unitPriceNet = parsePrice(row[priceI]) ?? 0;
    const quantity = parseQty(row[qtyI]) ?? 0;
    const discountAmount = discountI >= 0 ? parseMoney(row[discountI]) ?? 0 : 0;
    const lineTotalNet = totalI >= 0 ? parseMoney(row[totalI]) ?? roundMoney(unitPriceNet * quantity - discountAmount) : roundMoney(unitPriceNet * quantity - discountAmount);
    const key = `${foldKey(warehouse)}|${documentDate}|${foldKey(documentNumber)}|${supplierKey(supplierOib, supplierName)}`;
    const lineIndex = counters.get(key) ?? 0;
    counters.set(key, lineIndex + 1);
    lines.push({
      warehouse,
      documentDate,
      documentNumber,
      supplierOib,
      supplierName,
      supplierKey: supplierKey(supplierOib, supplierName),
      articleName,
      articleKey: foldKey(articleName),
      unitPriceNet: effectiveUnitPrice(unitPriceNet, quantity, discountAmount, lineTotalNet),
      quantity,
      discountAmount,
      lineTotalNet,
      lineIndex,
      paymentMethod: payI >= 0 ? String(row[payI] ?? "").trim() || null : null,
      invoiceNumber: invoiceI >= 0 ? String(row[invoiceI] ?? "").trim() || null : null,
    });
  }
  if (lines.length === 0) return { ok: false, error: "Nema ispravnih stavki primki." };
  if (lines.length > PURCHASE_LINE_MAX_ROWS) return { ok: false, error: `Najviše ${PURCHASE_LINE_MAX_ROWS} stavki po uvozu.` };
  return { ok: true, lines };
}

export function parsePurchaseLinesImport(body: unknown): { ok: true; lines: ParsedPurchaseLine[] } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "JSON treba polje rows ili lines." };
  const input = body as { rows?: unknown; lines?: unknown };
  const rawRows = Array.isArray(input.rows) ? input.rows : Array.isArray(input.lines) ? input.lines : null;
  if (!rawRows) return { ok: false, error: "JSON treba polje rows ili lines." };
  if (rawRows.length === 0) return { ok: false, error: "Nema stavki za uvoz." };
  if (rawRows.length > PURCHASE_LINE_MAX_ROWS) return { ok: false, error: `Najviše ${PURCHASE_LINE_MAX_ROWS} stavki po zahtjevu.` };
  const table: string[][] = [[
    "Skladište", "Datum temelja", "Oznaka temelja", "OIB dobavljača", "Dobavljač", "Artikl", "Nabavna cijena", "Količina", "Iznos rabata", "Ukupno", "Način plaćanja", "Broj računa", "lineIndex",
  ]];
  const explicitIndex: (number | null)[] = [];
  for (const [index, raw] of rawRows.entries()) {
    if (!raw || typeof raw !== "object") return { ok: false, error: `Stavka ${index + 1} nije objekt.` };
    const row = raw as Record<string, unknown>;
    table.push([
      String(row.warehouse ?? row.skladiste ?? row.Skladište ?? ""),
      String(row.documentDate ?? row.date ?? row.datumTemelja ?? row["Datum temelja"] ?? ""),
      String(row.documentNumber ?? row.oznakaTemelja ?? row["Oznaka temelja"] ?? ""),
      String(row.supplierOib ?? row.oib ?? row["OIB dobavljača"] ?? ""),
      String(row.supplierName ?? row.dobavljac ?? row["Dobavljač"] ?? ""),
      String(row.articleName ?? row.article ?? row.artikl ?? row.Artikl ?? ""),
      String(row.unitPriceNet ?? row.nabavnaCijena ?? row["Nabavna cijena"] ?? ""),
      String(row.quantity ?? row.kolicina ?? row["Količina"] ?? ""),
      String(row.discountAmount ?? row.rabat ?? row["Iznos rabata"] ?? "0"),
      String(row.lineTotalNet ?? row.ukupno ?? row.Ukupno ?? ""),
      String(row.paymentMethod ?? row.nacinPlacanja ?? ""),
      String(row.invoiceNumber ?? row.brojRacuna ?? ""),
      "",
    ]);
    const lineIndex = row.lineIndex === undefined || row.lineIndex === null || row.lineIndex === "" ? null : Number(row.lineIndex);
    if (lineIndex !== null && (!Number.isInteger(lineIndex) || lineIndex < 0)) {
      return { ok: false, error: `Stavka ${index + 1}: lineIndex nije ispravan.` };
    }
    explicitIndex.push(lineIndex);
  }
  const parsed = rowsToPurchaseLines(table);
  if (!parsed.ok) return parsed;
  if (explicitIndex.some((value) => value !== null)) {
    parsed.lines.forEach((line, index) => {
      const forced = explicitIndex[index];
      if (forced !== null && forced !== undefined) line.lineIndex = forced;
    });
  }
  return parsed;
}

export function monthRange(year: number, month: number): { from: string; to: string } | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return null;
  const from = `${year}-${String(month).padStart(2, "0")}-01`;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from, to: `${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}` };
}

export function weekRange(isoMonday: string): { from: string; to: string } {
  const from = mondayOf(isoMonday);
  return { from, to: addIsoDays(from, 6) };
}

export function formatHrPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value.toLocaleString("hr-HR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
}

export function variancePctPoints(actualPct: number | null, theoreticalPct: number | null): number | null {
  if (actualPct === null || theoreticalPct === null) return null;
  return roundMoney(actualPct - theoreticalPct);
}
