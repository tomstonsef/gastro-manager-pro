export const LOCATION_LOGOS = [
  { key: "kitchen-bar", label: "Znak Kitchen & Bar", accent: "#14205A" },
  { key: "kitchen", label: "Znak Kitchen", accent: "#14205A" },
  { key: "pancakes", label: "Znak palačinki", accent: "#602E25" },
  { key: "street-food", label: "Znak Street Food", accent: "#DB232F" },
] as const;

export type LocationLogoKey = (typeof LOCATION_LOGOS)[number]["key"];

const KEYS = new Set<string>(LOCATION_LOGOS.map((logo) => logo.key));

export function normalizeLogoKey(value: string): LocationLogoKey | null {
  const key = value.trim();
  return KEYS.has(key) ? (key as LocationLogoKey) : null;
}

export function normalizeAccent(value: string): string | null {
  const color = value.trim();
  if (!color) return null;
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color.toUpperCase() : null;
}

export function logoSrc(key: string | null | undefined): string | null {
  if (!key || !KEYS.has(key)) return null;
  return `/brand/zap-${key}.webp`;
}
