import { pctOf, roundMoney } from "@/lib/phase2-rules";

export type RosterDayPlan = {
  date: string;
  locationId: string | null;
  plannedHours: number;
  plannedLabourCost: number;
  forecastNet: number;
  labourPct: number | null;
  targetPct: number;
  overTarget: boolean;
  missingWageCount: number;
};

export function employerHourlyCost(input: {
  salaryCents: number | null;
  employerContributionPct: number;
  monthlyHours: number;
}): number | null {
  if (input.salaryCents === null || input.salaryCents <= 0 || input.monthlyHours <= 0) return null;
  const monthlyGross = input.salaryCents / 100;
  const employerMonthly = monthlyGross * (1 + input.employerContributionPct / 100);
  return roundMoney(employerMonthly / input.monthlyHours);
}

export function allocatePayrollHourly(monthAmount: number, plannedHoursInMonth: number): number | null {
  if (monthAmount <= 0 || plannedHoursInMonth <= 0) return null;
  return roundMoney(monthAmount / plannedHoursInMonth);
}

export function rosterDayPlan(input: {
  date: string;
  locationId: string | null;
  plannedHours: number;
  plannedLabourCost: number;
  forecastNet: number;
  targetPct: number;
  missingWageCount: number;
}): RosterDayPlan {
  const labourPct = pctOf(input.plannedLabourCost, input.forecastNet);
  return {
    date: input.date,
    locationId: input.locationId,
    plannedHours: roundMoney(input.plannedHours),
    plannedLabourCost: roundMoney(input.plannedLabourCost),
    forecastNet: roundMoney(input.forecastNet),
    labourPct,
    targetPct: input.targetPct,
    overTarget: labourPct !== null && labourPct > input.targetPct,
    missingWageCount: input.missingWageCount,
  };
}
