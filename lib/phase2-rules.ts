import { formatEur, formatIsoHr } from "@/lib/wolt-rules";

export { formatEur, formatIsoHr };

export const PHASE2_UNAUTH = "Prijava je obavezna.";
export const PHASE2_FORBIDDEN = "Nemate ovlast za ovaj modul.";
export const PHASE2_SQL_PATH = "prisma/manual/20261229190000_phase2_ops.sql";
export const PHASE2_MIGRATION_HINT = `Primijenite ručni SQL ${PHASE2_SQL_PATH} u Supabase SQL editoru.`;

export const DEFAULT_LABOUR_TARGET_PCT = 30;
export const DEFAULT_EMPLOYER_CONTRIBUTION_PCT = 16.5;
export const DEFAULT_MONTHLY_HOURS = 174;
export const DEFAULT_WEEKLY_HOUR_LIMIT = 50;
export const DEFAULT_YEARLY_OVERTIME_LIMIT = 180;
export const COLLECTIVE_YEARLY_OVERTIME_LIMIT = 250;
export const DEFAULT_ORDER_HORIZON_DAYS = 7;
export const DEFAULT_COMMISSION_ALERT_PP = 1;
export const DAILY_REST_HOURS = 12;
export const WEEKLY_REST_HOURS = 24;
export const WEEKLY_REST_WITH_DAILY_HOURS = 36;
export const FULL_TIME_WEEKLY_HOURS = 40;
export const NIGHT_START_HOUR = 22;
export const NIGHT_END_HOUR = 6;
export const MINOR_AGE = 18;
export const MINOR_DAILY_HOURS = 8;
export const MINOR_WEEKLY_HOURS = 40;

export type Phase2SettingsView = {
  labourTargetPct: number;
  employerContributionPct: number;
  monthlyHours: number;
  weeklyHourLimit: number;
  yearlyOvertimeLimit: number;
  collectiveAgreementOvertime: boolean;
  orderHorizonDays: number;
  commissionAlertPp: number;
};

export function defaultPhase2Settings(): Phase2SettingsView {
  return {
    labourTargetPct: DEFAULT_LABOUR_TARGET_PCT,
    employerContributionPct: DEFAULT_EMPLOYER_CONTRIBUTION_PCT,
    monthlyHours: DEFAULT_MONTHLY_HOURS,
    weeklyHourLimit: DEFAULT_WEEKLY_HOUR_LIMIT,
    yearlyOvertimeLimit: DEFAULT_YEARLY_OVERTIME_LIMIT,
    collectiveAgreementOvertime: false,
    orderHorizonDays: DEFAULT_ORDER_HORIZON_DAYS,
    commissionAlertPp: DEFAULT_COMMISSION_ALERT_PP,
  };
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function roundQty(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function formatHrPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value.toLocaleString("hr-HR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
}

export function pctOf(part: number, whole: number): number | null {
  if (!whole) return null;
  return roundMoney((part / whole) * 100);
}

export function utcDate(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

export function isoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function yearlyOvertimeCap(settings: Phase2SettingsView): number {
  return settings.collectiveAgreementOvertime ? COLLECTIVE_YEARLY_OVERTIME_LIMIT : settings.yearlyOvertimeLimit;
}
