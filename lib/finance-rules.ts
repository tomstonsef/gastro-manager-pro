export const EXPENSE_CATEGORIES = ["DOBAVLJACI", "NAJAM", "REZIJE", "PLACE", "ODRZAVANJE", "MARKETING", "OSTALO"] as const;
export const INCOME_CATEGORIES = ["PRIHOD_KASA", "PRIHOD_WOLT", "PRIHOD_OSTALO"] as const;

export const FINANCE_CATEGORY_LABELS: Record<string, string> = {
  DOBAVLJACI: "Dobavljači / Namirnice",
  NAJAM: "Najam",
  REZIJE: "Režije",
  PLACE: "Plaće i doprinosi",
  ODRZAVANJE: "Održavanje i oprema",
  MARKETING: "Marketing i dostava",
  OSTALO: "Ostalo",
  PRIHOD_KASA: "Prihod kasa / Remaris",
  PRIHOD_WOLT: "Prihod Wolt / Dostava",
  PRIHOD_OSTALO: "Ostali prihodi",
};

export type FinanceKindName = "INCOME" | "EXPENSE";
export type PaymentStatusName = "UNPAID" | "PAID";

export function categoriesFor(kind: FinanceKindName): readonly string[] {
  return kind === "INCOME" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
}

export function categoryMatchesKind(kind: FinanceKindName, category: string): boolean {
  return categoriesFor(kind).includes(category);
}

export type LedgerLine = {
  kind: FinanceKindName;
  category: string;
  amountCents: number;
  paymentStatus: PaymentStatusName;
  dueDate: string | null;
};

export function isOverdue(status: PaymentStatusName, dueDate: string | null, today: string): boolean {
  return status === "UNPAID" && Boolean(dueDate) && (dueDate as string) < today;
}

export function summarizeMonth(entries: LedgerLine[], today: string) {
  let income = 0;
  let expense = 0;
  let unpaidCount = 0;
  let unpaidTotal = 0;
  let overdueCount = 0;
  let overdueTotal = 0;
  const byCategory: Record<string, number> = {};
  for (const entry of entries) {
    if (entry.kind === "INCOME") income += entry.amountCents;
    else expense += entry.amountCents;
    byCategory[entry.category] = (byCategory[entry.category] ?? 0) + (entry.kind === "EXPENSE" ? -entry.amountCents : entry.amountCents);
    if (entry.paymentStatus === "UNPAID") {
      unpaidCount += 1;
      unpaidTotal += entry.amountCents;
      if (isOverdue(entry.paymentStatus, entry.dueDate, today)) {
        overdueCount += 1;
        overdueTotal += entry.amountCents;
      }
    }
  }
  return { income, expense, net: income - expense, unpaidCount, unpaidTotal, overdueCount, overdueTotal, byCategory };
}
