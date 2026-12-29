import { addIsoDays, mondayOf } from "@/lib/ops-rules";
import { explodeRecipeIngredients, roundMoney, type RecipeCostInput } from "@/lib/food-cost-rules";

export const PHASE3_UNAUTH = "Prijava je obavezna.";
export const PHASE3_FORBIDDEN = "Nemate ovlast za ovaj modul.";
export const PHASE3_SQL = "prisma/manual/20261229210000_phase3_ops.sql";
export const ERACUN_MAX_BYTES = 4 * 1024 * 1024;
export const DEFAULT_LABOUR_TARGET_PCT = 30;
export const DEFAULT_FOOD_COST_VARIANCE_ALERT_EUR = 50;
export const DEFAULT_WASTE_ALERT_EUR = 30;

export const EU_ALLERGENS = [
  "GLUTEN",
  "CRUSTACEANS",
  "EGGS",
  "FISH",
  "PEANUTS",
  "SOY",
  "MILK",
  "NUTS",
  "CELERY",
  "MUSTARD",
  "SESAME",
  "SULPHITES",
  "LUPIN",
  "MOLLUSCS",
] as const;

export type EuAllergenCode = (typeof EU_ALLERGENS)[number];

export const EU_ALLERGEN_LABELS: Record<EuAllergenCode, string> = {
  GLUTEN: "Žitarice koje sadrže gluten",
  CRUSTACEANS: "Rakovi",
  EGGS: "Jaja",
  FISH: "Ribe",
  PEANUTS: "Kikiriki",
  SOY: "Soja",
  MILK: "Mlijeko",
  NUTS: "Orašasti plodovi",
  CELERY: "Celer",
  MUSTARD: "Gorušica",
  SESAME: "Sjemenke sezama",
  SULPHITES: "Sumporov dioksid i sulfiti",
  LUPIN: "Lupina",
  MOLLUSCS: "Mekušci",
};

export const EU_ALLERGEN_SHORT: Record<EuAllergenCode, string> = {
  GLUTEN: "Gluten",
  CRUSTACEANS: "Rakovi",
  EGGS: "Jaja",
  FISH: "Riba",
  PEANUTS: "Kikiriki",
  SOY: "Soja",
  MILK: "Mlijeko",
  NUTS: "Orašasti",
  CELERY: "Celer",
  MUSTARD: "Gorušica",
  SESAME: "Sezam",
  SULPHITES: "Sulfiti",
  LUPIN: "Lupina",
  MOLLUSCS: "Mekušci",
};

export type MenuQuadrant = "STAR" | "PLOWHORSE" | "PUZZLE" | "DOG";

export const MENU_QUADRANT_LABELS: Record<MenuQuadrant, string> = {
  STAR: "Zvijezde",
  PLOWHORSE: "Radni konji",
  PUZZLE: "Zagonetke",
  DOG: "Psi",
};

export const MENU_QUADRANT_ADVICE: Record<MenuQuadrant, string> = {
  STAR: "Zadržite kvalitetu i vidljivost. Ne mijenjajte recepturu bez potrebe.",
  PLOWHORSE: "Popularno, ali niska marža. Smanjite trošak porcije ili pažljivo podignite cijenu.",
  PUZZLE: "Visoka marža, slaba prodaja. Istaknite jelo, premjestite ga na jelovniku ili ga preimenujte.",
  DOG: "Slaba prodaja i niska marža. Razmotrite uklanjanje ili zamjenu.",
};

export type MenuEngineeringItem = {
  recipeId: string;
  name: string;
  brandId: string | null;
  brandName: string;
  quantity: number;
  salesNet: number;
  portionCost: number;
  sellingPriceNet: number | null;
  contributionMargin: number | null;
  popularityShare: number;
  quadrant: MenuQuadrant | null;
  recommendation: string;
};

export function isEuAllergen(value: string): value is EuAllergenCode {
  return (EU_ALLERGENS as readonly string[]).includes(value);
}

export function lastCompletedIsoWeek(today: string): { from: string; to: string; monday: string } {
  const thisMonday = mondayOf(today);
  const from = addIsoDays(thisMonday, -7);
  return { from, to: addIsoDays(from, 6), monday: from };
}

export function classifyMenuEngineering(
  rows: Array<Omit<MenuEngineeringItem, "popularityShare" | "quadrant" | "recommendation">>,
): MenuEngineeringItem[] {
  const sold = rows.filter((row) => row.quantity > 0 && row.contributionMargin !== null);
  const avgQty = sold.length ? sold.reduce((sum, row) => sum + row.quantity, 0) / sold.length : 0;
  const avgMargin = sold.length ? sold.reduce((sum, row) => sum + (row.contributionMargin ?? 0), 0) / sold.length : 0;
  const totalQty = rows.reduce((sum, row) => sum + row.quantity, 0);
  return rows.map((row) => {
    const popularityShare = totalQty > 0 ? roundMoney((row.quantity / totalQty) * 100) : 0;
    if (row.quantity <= 0 || row.contributionMargin === null) {
      return {
        ...row,
        popularityShare,
        quadrant: null,
        recommendation: row.contributionMargin === null
          ? "Nema neto prodajne cijene ili troška recepture. Dopunite recepturu."
          : "Nema prodaje u razdoblju. Provjerite mapiranje artikla.",
      };
    }
    const popular = row.quantity >= avgQty;
    const profitable = (row.contributionMargin ?? 0) >= avgMargin;
    const quadrant: MenuQuadrant = popular && profitable ? "STAR" : popular ? "PLOWHORSE" : profitable ? "PUZZLE" : "DOG";
    return {
      ...row,
      popularityShare,
      quadrant,
      recommendation: MENU_QUADRANT_ADVICE[quadrant],
    };
  });
}

export function deriveRecipeAllergens(
  recipeId: string,
  recipes: Map<string, RecipeCostInput>,
  ingredientAllergens: Map<string, EuAllergenCode[]>,
): EuAllergenCode[] {
  const exploded = explodeRecipeIngredients(recipeId, recipes, 1);
  const found = new Set<EuAllergenCode>();
  for (const ingredientId of exploded.keys()) {
    for (const allergen of ingredientAllergens.get(ingredientId) ?? []) found.add(allergen);
  }
  return EU_ALLERGENS.filter((code) => found.has(code));
}

export function allergenListLabel(codes: EuAllergenCode[]): string {
  if (codes.length === 0) return "Nema deklariranih alergena";
  return codes.map((code) => EU_ALLERGEN_LABELS[code]).join(", ");
}

export function labourOverTarget(labourPct: number | null, targetPct: number): boolean {
  return labourPct !== null && labourPct > targetPct;
}
