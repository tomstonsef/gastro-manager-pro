import type { UserRole } from "@prisma/client";
import { REMARIS_GROUPS, UNITS, parseQuantity, roundQty } from "@/lib/inventory-rules";

export const RECEIPT_STATUSES = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "BOOKED", "REJECTED"] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];

export const RECEIPT_STATUS_LABELS: Record<ReceiptStatus, string> = {
  DRAFT: "Nacrt",
  PENDING_APPROVAL: "Čeka odobrenje",
  APPROVED: "Odobreno",
  BOOKED: "Uneseno na skladište",
  REJECTED: "Odbijeno",
};

export const VAT_RATES = [25, 13, 5, 0] as const;
export const RECEIPT_UNITS = UNITS;
export const RECEIPT_GROUPS = REMARIS_GROUPS;

const APPROVER_ROLES: ReadonlySet<UserRole> = new Set(["OWNER", "MANAGER", "ADMIN"]);

export function canCreateGoodsReceipt(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER" || role === "EMPLOYEE";
}

export function canApproveGoodsReceipt(role: UserRole): boolean {
  return APPROVER_ROLES.has(role);
}

export function canRejectGoodsReceipt(role: UserRole): boolean {
  return APPROVER_ROLES.has(role);
}

export function canBookGoodsReceipt(role: UserRole): boolean {
  return APPROVER_ROLES.has(role);
}

export function canEditGoodsReceipt(status: ReceiptStatus): boolean {
  return status === "DRAFT" || status === "REJECTED";
}

/** Employees may open another worker's receipt only after it leaves draft/rejected. */
export function employeeCanSeeReceipt(
  actorId: string,
  receipt: { createdById: string | null; status: ReceiptStatus },
): boolean {
  if (receipt.createdById === actorId) return true;
  return receipt.status !== "DRAFT" && receipt.status !== "REJECTED";
}

export function employeeCanEditReceipt(
  actorId: string,
  receipt: { createdById: string | null; status: ReceiptStatus },
): boolean {
  return receipt.createdById === actorId && canEditGoodsReceipt(receipt.status);
}

export function employeeReceiptVisibility(actorId: string) {
  return {
    OR: [{ createdById: actorId }, { status: { notIn: ["DRAFT", "REJECTED"] as ReceiptStatus[] } }],
  };
}

export function toCents(value: number): number {
  return Math.round(value * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

export function formatEur(value: number): string {
  const negative = value < 0;
  const [whole, fraction] = Math.abs(value).toFixed(2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${negative ? "-" : ""}${grouped},${fraction} €`;
}

export function parseMoney(value: string): number | null {
  const trimmed = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!trimmed || !/^\d{1,8}(\.\d{1,4})?$/.test(trimmed)) return null;
  return Number(trimmed);
}

export function parseVatRate(value: string | number): number | null {
  const numeric = typeof value === "number" ? value : Number(String(value).trim().replace(",", "."));
  if (!VAT_RATES.includes(numeric as (typeof VAT_RATES)[number])) return null;
  return numeric;
}

export function lineTotals(quantity: number, unitPrice: number, vatRate: number): { lineNet: number; lineVat: number; lineGross: number } {
  const lineNet = fromCents(Math.round(quantity * unitPrice * 100));
  const lineVat = fromCents(Math.round((toCents(lineNet) * vatRate) / 100));
  const lineGross = fromCents(toCents(lineNet) + toCents(lineVat));
  return { lineNet, lineVat, lineGross };
}

export function receiptTotals(lines: Array<{ lineNet: number; lineVat: number; lineGross: number }>): {
  totalNet: number;
  totalVat: number;
  totalGross: number;
} {
  let net = 0;
  let vat = 0;
  let gross = 0;
  for (const line of lines) {
    net += toCents(line.lineNet);
    vat += toCents(line.lineVat);
    gross += toCents(line.lineGross);
  }
  return { totalNet: fromCents(net), totalVat: fromCents(vat), totalGross: fromCents(gross) };
}

export function receiptYear(isoDate: string): number | null {
  const match = /^(\d{4})-\d{2}-\d{2}$/.exec(isoDate);
  if (!match) return null;
  const year = Number(match[1]);
  return year >= 2000 && year <= 2100 ? year : null;
}

export function formatReceiptNumber(year: number, sequence: number): string {
  return `${year}-${String(sequence).padStart(4, "0")}`;
}

export function nextReceiptNumber(year: number, existing: readonly string[]): string {
  const prefix = `${year}-`;
  let max = 0;
  for (const value of existing) {
    if (!value.startsWith(prefix)) continue;
    const sequence = Number(value.slice(prefix.length));
    if (Number.isInteger(sequence) && sequence > max) max = sequence;
  }
  return formatReceiptNumber(year, max + 1);
}

export function isReceiptNumber(value: string): boolean {
  return /^\d{4}-\d{4,}$/.test(value);
}

export type TransitionAction = "submit" | "approve" | "reject" | "book" | "reopen";

export function nextStatus(status: ReceiptStatus, action: TransitionAction): ReceiptStatus | null {
  if (action === "submit" && (status === "DRAFT" || status === "REJECTED")) return "PENDING_APPROVAL";
  if (action === "approve" && status === "PENDING_APPROVAL") return "APPROVED";
  if (action === "reject" && status === "PENDING_APPROVAL") return "REJECTED";
  if (action === "book" && status === "APPROVED") return "BOOKED";
  if (action === "reopen" && status === "REJECTED") return "DRAFT";
  return null;
}

export function assertTransition(status: ReceiptStatus, action: TransitionAction, role: UserRole): ReceiptStatus {
  if (action === "approve" && !canApproveGoodsReceipt(role)) {
    throw new Error("Samo vlasnik, voditelj ili administrator može odobriti primku.");
  }
  if (action === "reject" && !canRejectGoodsReceipt(role)) {
    throw new Error("Samo vlasnik, voditelj ili administrator može odbiti primku.");
  }
  if (action === "book") {
    if (!canBookGoodsReceipt(role)) throw new Error("Samo vlasnik, voditelj ili administrator može unijeti primku na skladište.");
    if (status === "BOOKED") throw new Error("Primka je već unesena na skladište.");
    if (status !== "APPROVED") throw new Error("Primka se može unijeti na skladište tek nakon odobrenja.");
  }
  if (action === "submit" && !canCreateGoodsReceipt(role)) {
    throw new Error("Nemate ovlast za slanje primke na odobrenje.");
  }
  const next = nextStatus(status, action);
  if (!next) {
    if (action === "book" && status === "BOOKED") throw new Error("Primka je već unesena na skladište.");
    throw new Error("Ova radnja nije dopuštena u trenutačnom statusu primke.");
  }
  return next;
}

export function bookingReference(receiptNumber: string): string {
  return `Primka ${receiptNumber}`;
}

export function monthBounds(isoDay: string): { from: string; to: string } {
  const [year, month] = isoDay.split("-").map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(last).padStart(2, "0")}` };
}

export type ReceiptLineDraft = {
  itemName: string;
  inventoryItemId: string;
  category: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  vatRate: number;
};

export function parseReceiptQuantity(value: string): number | null {
  const parsed = parseQuantity(value);
  if (parsed === null || parsed <= 0) return null;
  return roundQty(parsed);
}

export function normalizeCategory(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 80) return null;
  return trimmed;
}

export function displaySupplier(supplierName: string | null | undefined, fallback: string | null | undefined): string {
  return supplierName?.trim() || fallback?.trim() || "Bez dobavljača";
}
