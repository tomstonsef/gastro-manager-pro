export const UNITS = ["kg", "l", "kom", "pak"] as const;

export const REMARIS_GROUPS = [
  "Napitci",
  "Kave",
  "Sokovi",
  "Mineralne",
  "Pivo",
  "Vino",
  "Pjenušci",
  "Domaća žestoka",
  "Strana žestoka",
  "Ostalo",
  "Kruh i mlijeko",
  "Osnovne namirnice",
  "Meso",
  "Povrće",
  "Riba",
  "Voće",
  "Trgovačka roba",
  "povrće konz.",
  "matcha kg",
] as const;

export function normalizeCategory(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < 2 || trimmed.length > 80) return null;
  return trimmed;
}
export const MOVEMENT_KINDS = ["IN", "OUT", "WASTE", "ADJUSTMENT"] as const;

export type MovementKindName = (typeof MOVEMENT_KINDS)[number];

export function roundQty(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function parseQuantity(value: string): number | null {
  const trimmed = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!trimmed || !/^\d{1,9}(\.\d{1,3})?$/.test(trimmed)) return null;
  return roundQty(Number(trimmed));
}

export function parseSignedQuantity(value: string): number | null {
  const trimmed = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^-?\d{1,9}(\.\d{1,3})?$/.test(trimmed) || trimmed === "-" || Number(trimmed) === 0) return null;
  return roundQty(Number(trimmed));
}

export function movementDelta(kind: MovementKindName, quantity: number): number {
  const amount = roundQty(Math.abs(quantity));
  if (kind === "IN") return amount;
  if (kind === "OUT" || kind === "WASTE") return -amount;
  return roundQty(quantity);
}

export function applyDelta(current: number, delta: number): number | null {
  const next = roundQty(current + delta);
  return next < 0 ? null : next;
}

export function isLowStock(quantity: number, minimum: number): boolean {
  return quantity <= minimum;
}

export function stocktakeDelta(current: number, counted: number): number {
  return roundQty(counted - current);
}

export function isOib(value: string): boolean {
  return value === "" || /^\d{11}$/.test(value);
}
