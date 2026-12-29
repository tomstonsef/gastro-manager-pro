import type {
  DayBucket,
  FixedCostCategoryName,
  FixedCostFrequencyName,
  PayrollSource,
  WeekTotals,
} from "@/lib/weekly-result-rules";

export type LocationOption = { id: string; name: string };

export type FixedCostView = {
  id: string;
  locationId: string | null;
  locationName: string | null;
  category: FixedCostCategoryName;
  categoryLabel: string;
  name: string;
  amount: number;
  vatAmount: number | null;
  vatDeductible: boolean;
  frequency: FixedCostFrequencyName;
  validFrom: string;
  validTo: string | null;
  note: string | null;
};

export type PayrollOverrideView = {
  id: string;
  locationId: string | null;
  year: number;
  month: number;
  amount: number;
  note: string | null;
};

export type WeekDetail = WeekTotals & {
  days: DayBucket[];
  sources: {
    remaris: { date: string; objectName: string; register: string; paymentType: string; receiptCount: number; net: number; vat: number; pnp: number; gross: number }[];
    wolt: { brandName: string; periodFrom: string; periodTo: string; grossSales: number; commissionNet: number; commissionGross: number; otherFeesNet: number; otherFees: number; invoiceVat: number }[];
    supplier: { date: string; supplierName: string; net: number; vat: number; gross: number; estimated: boolean }[];
    finance: { date: string; kind: string; category: string; title: string; amount: number; included: boolean; reason: string }[];
    fixed: { name: string; category: string; amount: number }[];
  };
};

export type WeeklyResultBundle = {
  year: number;
  locationId: string | null;
  basis: "net" | "gross";
  locations: LocationOption[];
  woltSalesAlreadyInRemaris: boolean;
  purchaseVatRatePct: number;
  purchaseVatRateDerived: boolean;
  monthVatLiability: { month: string; outputVat: number; inputVat: number; vatLiability: number };
  canWrite: boolean;
  selected: WeekDetail;
  weeks: WeekTotals[];
  yearTotals: {
    revenue: number;
    expense: number;
    result: number;
    remarisRevenue: number;
    woltRevenue: number;
    supplierSpend: number;
    payroll: number;
    woltCosts: number;
    fixedTotal: number;
  };
  payrollMonths: { month: string; source: PayrollSource; label: string; amount: number }[];
  fixedCosts: FixedCostView[];
  payrollOverrides: PayrollOverrideView[];
  objectMaps: { id: string; objectName: string; locationId: string; locationName: string }[];
  rules: readonly string[];
  foodCost: {
    theoreticalCost: number;
    actualCost: number;
    varianceEur: number;
    theoreticalPct: number | null;
    actualPct: number | null;
    variancePp: number | null;
    salesNet: number;
  } | null;
};
