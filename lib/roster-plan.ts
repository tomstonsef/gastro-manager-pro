import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { loadForecastBoard } from "@/lib/forecast";
import { checkLabourLaw, plannedHours, type LabourWarning } from "@/lib/labour-law";
import { addIsoDays, mondayOf } from "@/lib/ops-rules";
import { canManageEmployees, canSeeSalary } from "@/lib/permissions";
import { decimal, loadDateOfBirthMap, loadPhase2Settings, locationScope, Phase2Error } from "@/lib/phase2";
import { PHASE2_FORBIDDEN, utcDate } from "@/lib/phase2-rules";
import { prisma } from "@/lib/prisma";
import { allocatePayrollHourly, employerHourlyCost, rosterDayPlan } from "@/lib/roster-plan-rules";
import { zagrebDay } from "@/lib/ops-rules";

function assertReader(actor: CurrentUser) {
  if (!canManageEmployees(actor.role) && actor.role !== "EMPLOYEE") throw new Phase2Error(PHASE2_FORBIDDEN);
}

export async function loadLabourWarnings(actor: CurrentUser, from: Date, to: Date): Promise<LabourWarning[]> {
  const settings = await loadPhase2Settings(actor.companyId);
  const shifts = await prisma.shift.findMany({
    where: {
      companyId: actor.companyId,
      startsAt: { gte: from, lt: to },
      ...(actor.role === "EMPLOYEE" ? { userId: actor.id } : actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds } }),
    },
    select: {
      id: true,
      userId: true,
      startsAt: true,
      endsAt: true,
      kind: true,
      user: { select: { fullName: true } },
    },
  });
  const births = await loadDateOfBirthMap(actor.companyId);
  const overtime = await prisma.timeEntry.findMany({
    where: {
      companyId: actor.companyId,
      kind: "OVERTIME",
      startedAt: { gte: new Date(`${from.getUTCFullYear()}-01-01T00:00:00.000Z`) },
    },
    select: { userId: true, startedAt: true, endedAt: true },
  });
  const overtimeHoursByUserYear = new Map<string, number>();
  for (const entry of overtime) {
    if (!entry.endedAt) continue;
    const year = zagrebDay(entry.startedAt).slice(0, 4);
    const hours = Math.max(0, (entry.endedAt.getTime() - entry.startedAt.getTime()) / 3_600_000);
    const key = `${entry.userId}:${year}`;
    overtimeHoursByUserYear.set(key, (overtimeHoursByUserYear.get(key) ?? 0) + hours);
  }
  return checkLabourLaw({
    shifts: shifts.map((shift) => ({
      id: shift.id,
      userId: shift.userId,
      fullName: shift.user.fullName,
      startsAt: shift.startsAt,
      endsAt: shift.endsAt,
      kind: shift.kind,
    })),
    settings,
    dateOfBirthByUser: births,
    overtimeHoursByUserYear,
  });
}

export async function loadRosterPlan(actor: CurrentUser, input: { week: string; locationId?: string | null }) {
  assertReader(actor);
  if (!canManageEmployees(actor.role)) throw new Phase2Error("Plan rada i trošak rada vide vlasnik, administrator i voditelj.");
  const week = mondayOf(input.week);
  const to = addIsoDays(week, 6);
  const locationId = input.locationId?.trim() || null;
  const settings = await loadPhase2Settings(actor.companyId);
  const forecast = await loadForecastBoard(actor, { from: week, to, locationId });
  const forecastByDate = new Map(forecast.points.map((point) => [point.date, point.forecastNet]));

  const shifts = await prisma.shift.findMany({
    where: {
      companyId: actor.companyId,
      kind: "WORK",
      startsAt: { gte: utcDate(week), lt: utcDate(addIsoDays(to, 1)) },
      ...(locationId ? { locationId } : locationScope(actor)),
    },
    select: {
      userId: true,
      locationId: true,
      startsAt: true,
      endsAt: true,
      kind: true,
      user: { select: { salaryCents: true, fullName: true } },
    },
  });

  const month = Number(week.slice(5, 7));
  const year = Number(week.slice(0, 4));
  const payroll = await prisma.payrollMonthOverride.findMany({
    where: { companyId: actor.companyId, year, month, ...(locationId ? { locationId } : {}) },
  });
  const payrollAmount = payroll.reduce((sum, row) => sum + decimal(row.amount), 0);

  const hoursByUser = new Map<string, number>();
  for (const shift of shifts) {
    hoursByUser.set(shift.userId, (hoursByUser.get(shift.userId) ?? 0) + plannedHours(shift));
  }
  const monthHours = [...hoursByUser.values()].reduce((sum, value) => sum + value, 0);
  const payrollHourly = allocatePayrollHourly(payrollAmount, monthHours);

  const days = [];
  for (let index = 0; index < 7; index += 1) {
    const date = addIsoDays(week, index);
    const dayShifts = shifts.filter((shift) => zagrebDay(shift.startsAt) === date);
    let planned = 0;
    let cost = 0;
    let missingWageCount = 0;
    for (const shift of dayShifts) {
      const hours = plannedHours(shift);
      planned += hours;
      const hourly = employerHourlyCost({
        salaryCents: canSeeSalary(actor.role) || actor.role === "MANAGER" ? shift.user.salaryCents : shift.user.salaryCents,
        employerContributionPct: settings.employerContributionPct,
        monthlyHours: settings.monthlyHours,
      }) ?? payrollHourly;
      if (hourly === null) missingWageCount += 1;
      else cost += hours * hourly;
    }
    days.push(rosterDayPlan({
      date,
      locationId,
      plannedHours: planned,
      plannedLabourCost: cost,
      forecastNet: forecastByDate.get(date) ?? 0,
      targetPct: settings.labourTargetPct,
      missingWageCount,
    }));
  }

  const warnings = await loadLabourWarnings(actor, utcDate(addIsoDays(week, -1)), utcDate(addIsoDays(to, 2)));
  const locations = await prisma.location.findMany({
    where: { companyId: actor.companyId, isActive: true, ...(actor.managesAllLocations ? {} : { id: { in: actor.locationIds } }) },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  return {
    week,
    to,
    locationId,
    locations,
    settings,
    days,
    warnings,
    showWages: canSeeSalary(actor.role) || actor.role === "MANAGER",
    forecastAccuracy: forecast.accuracy,
  };
}
