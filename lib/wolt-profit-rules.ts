import { pctOf, roundMoney } from "@/lib/phase2-rules";

export type WoltProfitRow = {
  brandId: string;
  brandName: string;
  weekFrom: string;
  weekTo: string;
  netRevenue: number;
  commissionNet: number;
  feesNet: number;
  foodCostNet: number;
  contribution: number;
  contributionPct: number | null;
  commissionPct: number | null;
};

export function woltContribution(input: {
  netRevenue: number;
  commissionNet: number;
  feesNet: number;
  foodCostNet: number;
}): { contribution: number; contributionPct: number | null; commissionPct: number | null } {
  const contribution = roundMoney(input.netRevenue - input.commissionNet - input.feesNet - input.foodCostNet);
  return {
    contribution,
    contributionPct: pctOf(contribution, input.netRevenue),
    commissionPct: pctOf(input.commissionNet, input.netRevenue),
  };
}

export function commissionRateChanged(previousPct: number | null, currentPct: number | null, alertPp: number): boolean {
  if (previousPct === null || currentPct === null) return false;
  return Math.abs(currentPct - previousPct) >= alertPp;
}

export function allocatePeriodToWeek(input: {
  periodFrom: string;
  periodTo: string;
  weekFrom: string;
  weekTo: string;
  amount: number;
}): number {
  const start = input.periodFrom > input.weekFrom ? input.periodFrom : input.weekFrom;
  const end = input.periodTo < input.weekTo ? input.periodTo : input.weekTo;
  if (start > end) return 0;
  const periodDays = daysInclusive(input.periodFrom, input.periodTo);
  const overlap = daysInclusive(start, end);
  if (periodDays <= 0) return 0;
  return roundMoney(input.amount * (overlap / periodDays));
}

function daysInclusive(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return 0;
  return Math.round((end - start) / 86400000) + 1;
}
