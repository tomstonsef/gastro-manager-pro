import { roundMoney, roundQty } from "@/lib/phase2-rules";

export const WASTE_REASONS = ["ISTEKLO", "PRIPREMA", "POVRAT", "KVAR", "OSTALO"] as const;
export type WasteReasonName = (typeof WASTE_REASONS)[number];

export const WASTE_REASON_LABELS: Record<WasteReasonName, string> = {
  ISTEKLO: "Isteklo",
  PRIPREMA: "Priprema",
  POVRAT: "Povrat",
  KVAR: "Kvar",
  OSTALO: "Ostalo",
};

export const WASTE_KINDS = ["INGREDIENT", "DISH"] as const;
export type WasteKindName = (typeof WASTE_KINDS)[number];

export function parseWasteReason(value: unknown): WasteReasonName | null {
  const raw = String(value ?? "").trim().toUpperCase();
  return (WASTE_REASONS as readonly string[]).includes(raw) ? raw as WasteReasonName : null;
}

export function parseWasteKind(value: unknown): WasteKindName | null {
  const raw = String(value ?? "").trim().toUpperCase();
  return (WASTE_KINDS as readonly string[]).includes(raw) ? raw as WasteKindName : null;
}

export function wasteNetCost(quantity: number, unitNet: number): number {
  return roundMoney(Math.max(0, quantity) * Math.max(0, unitNet));
}

export function weeklyWasteTotals(entries: { occurredOn: string; netCost: number; reason: WasteReasonName }[]): {
  totalNet: number;
  byReason: Record<WasteReasonName, number>;
  byDay: { date: string; net: number }[];
} {
  const byReason = { ISTEKLO: 0, PRIPREMA: 0, POVRAT: 0, KVAR: 0, OSTALO: 0 };
  const byDayMap = new Map<string, number>();
  let totalNet = 0;
  for (const entry of entries) {
    const cost = roundMoney(entry.netCost);
    totalNet = roundMoney(totalNet + cost);
    byReason[entry.reason] = roundMoney(byReason[entry.reason] + cost);
    byDayMap.set(entry.occurredOn, roundMoney((byDayMap.get(entry.occurredOn) ?? 0) + cost));
  }
  return {
    totalNet,
    byReason,
    byDay: [...byDayMap.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, net]) => ({ date, net })),
  };
}

export function parseWasteQty(value: unknown): number | null {
  const raw = String(value ?? "").trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(raw)) return null;
  const qty = roundQty(Number(raw));
  return qty > 0 ? qty : null;
}
