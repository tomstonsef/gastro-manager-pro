export const HACCP_EQUIPMENT_CATEGORIES = ["FRIDGE", "FREEZER", "PREP_TABLE", "HOT_HOLD", "OTHER"] as const;
export type HaccpEquipmentCategoryName = (typeof HACCP_EQUIPMENT_CATEGORIES)[number];

export const HACCP_TEMP_SLOTS = ["MORNING", "MIDDAY", "EVENING"] as const;
export type HaccpTempSlotName = (typeof HACCP_TEMP_SLOTS)[number];

export const HACCP_DELIVERY_DECISIONS = ["ACCEPTED", "REJECTED"] as const;
export type HaccpDeliveryDecisionName = (typeof HACCP_DELIVERY_DECISIONS)[number];

export const HACCP_CHECKLIST_KINDS = ["OPENING", "CLOSING", "WEEKLY_CLEANING"] as const;
export type HaccpChecklistKindName = (typeof HACCP_CHECKLIST_KINDS)[number];

export const HACCP_CATEGORY_LABELS: Record<HaccpEquipmentCategoryName, string> = {
  FRIDGE: "Hladnjak",
  FREEZER: "Zamrzivač",
  PREP_TABLE: "Rashladni stol",
  HOT_HOLD: "Toplo držanje",
  OTHER: "Ostalo",
};

export const HACCP_SLOT_LABELS: Record<HaccpTempSlotName, string> = {
  MORNING: "Jutro",
  MIDDAY: "Podne",
  EVENING: "Večer",
};

export const HACCP_CHECKLIST_LABELS: Record<HaccpChecklistKindName, string> = {
  OPENING: "Otvaranje",
  CLOSING: "Zatvaranje",
  WEEKLY_CLEANING: "Tjedno čišćenje",
};

export const HACCP_DELIVERY_LABELS: Record<HaccpDeliveryDecisionName, string> = {
  ACCEPTED: "Prihvaćeno",
  REJECTED: "Odbijeno",
};

export type HaccpEquipmentPreset = {
  key: string;
  name: string;
  category: HaccpEquipmentCategoryName;
  minTempC: number | null;
  maxTempC: number | null;
};

export const HACCP_EQUIPMENT_PRESETS: HaccpEquipmentPreset[] = [
  { key: "kitchen-fridge", name: "Kuhinjski hladnjak", category: "FRIDGE", minTempC: 0, maxTempC: 4 },
  { key: "freezer", name: "Zamrzivač", category: "FREEZER", minTempC: null, maxTempC: -18 },
  { key: "prep-table", name: "Rashladni stol", category: "PREP_TABLE", minTempC: 0, maxTempC: 4 },
  { key: "bar-fridge", name: "Šank hladnjak", category: "FRIDGE", minTempC: 0, maxTempC: 4 },
  { key: "hot-hold", name: "Topla vitrina", category: "HOT_HOLD", minTempC: 63, maxTempC: null },
];

export const DEFAULT_HACCP_CHECKLISTS: Record<HaccpChecklistKindName, { title: string; items: string[] }> = {
  OPENING: {
    title: "Check-lista otvaranja",
    items: [
      "Provjerene temperature rashladnih i toplih uređaja",
      "Radne površine čiste i dezinficirane",
      "Osoblje u čistoj radnoj odjeći, ruke oprane",
      "Sredstva za pranje ruku i papirnati ručnici dostupni",
      "Rokovi trajanja namirnica pregledani",
      "Oprema ispravna, bez vidljivih kvarova",
    ],
  },
  CLOSING: {
    title: "Check-lista zatvaranja",
    items: [
      "Temperature rashladnih uređaja upisane",
      "Radne površine i oprema očišćeni",
      "Namirnice pokrivene i pravilno pohranjene",
      "Otpad odložen, kante ispražnjene",
      "Podovi pometeni i oprani",
      "Uređaji ugašeni ili ostavljeni u ispravnom režimu, lokal zaključan",
    ],
  },
  WEEKLY_CLEANING: {
    title: "Tjedno čišćenje",
    items: [
      "Hladnjaci i zamrzivači očišćeni iznutra",
      "Rashladni stolovi i police dezinficirani",
      "Napa i filteri vizualno pregledani",
      "Sanitarni čvorovi temeljito očišćeni",
      "Skladište pregledano, istekli proizvodi uklonjeni",
      "Odvodi i podovi dubinski očišćeni",
    ],
  },
};

export const HACCP_CORRECTIVE_REQUIRED = "Za temperaturu izvan dopuštenog raspona upišite korektivnu mjeru.";
export const HACCP_DELIVERY_CORRECTIVE_REQUIRED = "Za odbijenu ili nesukladnu isporuku upišite korektivnu mjeru.";
export const HACCP_HISTORICAL_MESSAGE = "Povijesne HACCP unose može mijenjati ili brisati samo vlasnik ili voditelj.";

export function isHaccpCategory(value: string): value is HaccpEquipmentCategoryName {
  return (HACCP_EQUIPMENT_CATEGORIES as readonly string[]).includes(value);
}

export function isHaccpSlot(value: string): value is HaccpTempSlotName {
  return (HACCP_TEMP_SLOTS as readonly string[]).includes(value);
}

export function isHaccpChecklistKind(value: string): value is HaccpChecklistKindName {
  return (HACCP_CHECKLIST_KINDS as readonly string[]).includes(value);
}

export function isHaccpDecision(value: string): value is HaccpDeliveryDecisionName {
  return (HACCP_DELIVERY_DECISIONS as readonly string[]).includes(value);
}

export function parseTempC(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return roundTemp(value);
  if (typeof value !== "string") return null;
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < -40 || parsed > 120) return null;
  return roundTemp(parsed);
}

export function roundTemp(value: number): number {
  return Math.round(value * 10) / 10;
}

export function isOutOfRange(tempC: number, minTempC: number | null, maxTempC: number | null): boolean {
  if (minTempC !== null && tempC < minTempC) return true;
  if (maxTempC !== null && tempC > maxTempC) return true;
  return false;
}

export function requireCorrectiveAction(outOfRange: boolean, correctiveAction: string): string | null {
  const text = correctiveAction.trim();
  if (outOfRange && text.length < 3) return HACCP_CORRECTIVE_REQUIRED;
  return null;
}

export function deliveryNeedsCorrective(input: {
  decision: HaccpDeliveryDecisionName;
  packagingOk: boolean;
  vehicleHygieneOk: boolean;
  expiryChecked: boolean;
}): boolean {
  return input.decision === "REJECTED" || !input.packagingOk || !input.vehicleHygieneOk || !input.expiryChecked;
}

export function requireDeliveryCorrective(needs: boolean, correctiveAction: string): string | null {
  const text = correctiveAction.trim();
  if (needs && text.length < 3) return HACCP_DELIVERY_CORRECTIVE_REQUIRED;
  return null;
}

export function employeeMayMutateHaccpDate(dateIso: string, todayIso: string): boolean {
  return dateIso === todayIso;
}

export function formatTempRange(minTempC: number | null, maxTempC: number | null): string {
  if (minTempC !== null && maxTempC !== null) return `${formatTemp(minTempC)} – ${formatTemp(maxTempC)} °C`;
  if (maxTempC !== null) return `≤ ${formatTemp(maxTempC)} °C`;
  if (minTempC !== null) return `≥ ${formatTemp(minTempC)} °C`;
  return "bez granice";
}

export function formatTemp(value: number): string {
  return value.toLocaleString("hr-HR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function checklistProgress(items: { checked: boolean }[]): { done: number; total: number; percent: number } {
  const total = items.length;
  const done = items.filter((item) => item.checked).length;
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}

export function currentMonthRange(todayIso: string): { from: string; to: string } {
  const match = /^(\d{4})-(\d{2})/.exec(todayIso);
  if (!match) return { from: todayIso, to: todayIso };
  const year = Number(match[1]);
  const month = Number(match[2]);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${match[1]}-${match[2]}-01`, to: `${match[1]}-${match[2]}-${String(last).padStart(2, "0")}` };
}

export const HACCP_CUSTOM_SUPPLIER = "__custom__";

function supplierKey(name: string): string {
  return name.trim().toLocaleLowerCase("hr-HR");
}

export function mergeHaccpDeliverySuppliers(
  catalogNames: Array<string | null | undefined>,
  extraNames: Array<string | null | undefined>,
): string[] {
  const byKey = new Map<string, string>();
  const consider = (raw: string | null | undefined) => {
    const name = raw?.trim() ?? "";
    if (name.length < 2) return;
    const key = supplierKey(name);
    if (!byKey.has(key)) byKey.set(key, name);
  };
  for (const name of catalogNames) consider(name);
  for (const name of extraNames) consider(name);
  return [...byKey.values()].sort((left, right) => left.localeCompare(right, "hr-HR"));
}

export function resolveHaccpDeliverySupplierName(choice: string, customName: string, knownNames: string[]): string {
  if (choice === HACCP_CUSTOM_SUPPLIER || !knownNames.includes(choice)) return customName.trim();
  return choice.trim();
}
