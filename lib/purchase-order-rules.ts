import { roundMoney, roundQty } from "@/lib/phase2-rules";

export const PURCHASE_ORDER_STATUSES = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "MANUALLY_SENT", "CANCELLED"] as const;
export type PurchaseOrderStatusName = (typeof PURCHASE_ORDER_STATUSES)[number];

export const PURCHASE_ORDER_STATUS_LABELS: Record<PurchaseOrderStatusName, string> = {
  DRAFT: "Nacrt",
  PENDING_APPROVAL: "Čeka odobrenje",
  APPROVED: "Odobreno",
  MANUALLY_SENT: "Ručno poslano",
  CANCELLED: "Otkazano",
};

export type OrderSuggestion = {
  locationId: string;
  locationName: string;
  supplierId: string | null;
  supplierName: string;
  inventoryItemId: string;
  name: string;
  unit: string;
  onHand: number;
  minQuantity: number;
  parQuantity: number;
  forecastUse: number;
  suggestedQty: number;
  unitPriceNet: number;
  lineNet: number;
  reason: string;
};

export function targetStock(parQuantity: number | null, minQuantity: number): number {
  if (parQuantity !== null && parQuantity > 0) return parQuantity;
  return Math.max(0, minQuantity);
}

export function suggestedOrderQty(input: {
  onHand: number;
  minQuantity: number;
  parQuantity: number | null;
  forecastUse: number;
}): { qty: number; reason: string } {
  const target = targetStock(input.parQuantity, input.minQuantity);
  const need = roundQty(Math.max(0, target + Math.max(0, input.forecastUse) - Math.max(0, input.onHand)));
  if (need <= 0) return { qty: 0, reason: "" };
  const parts: string[] = [];
  if (input.onHand <= input.minQuantity) parts.push("ispod minimuma");
  if (input.parQuantity !== null && input.onHand < input.parQuantity) parts.push("ispod par zalihe");
  if (input.forecastUse > 0) parts.push("prognoza × receptura");
  return { qty: need, reason: parts.join(", ") || "nadopuna" };
}

export function lineNet(quantity: number, unitPriceNet: number): number {
  return roundMoney(quantity * unitPriceNet);
}

export function canTransitionOrder(from: PurchaseOrderStatusName, to: PurchaseOrderStatusName): boolean {
  if (from === "DRAFT" && (to === "PENDING_APPROVAL" || to === "CANCELLED")) return true;
  if (from === "PENDING_APPROVAL" && (to === "APPROVED" || to === "DRAFT" || to === "CANCELLED")) return true;
  if (from === "APPROVED" && (to === "MANUALLY_SENT" || to === "CANCELLED")) return true;
  return false;
}

export function assertNeverAutoSend(): true {
  return true;
}
