import "server-only";
import type { Prisma } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth";
import { isMissingRelation } from "@/lib/errors";
import {
  defaultPhase2Settings,
  type Phase2SettingsView,
} from "@/lib/phase2-rules";
import { prisma } from "@/lib/prisma";

export class Phase2Error extends Error {
  constructor(message: string) {
    super(message);
    this.name = "Phase2Error";
  }
}

export function decimal(value: Prisma.Decimal | number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

export function locationScope(actor: CurrentUser): { locationId?: { in: string[] } } {
  if (actor.managesAllLocations) return {};
  return { locationId: { in: actor.locationIds } };
}

export async function loadPhase2Settings(companyId: string): Promise<Phase2SettingsView> {
  try {
    const existing = await prisma.phase2Settings.findUnique({ where: { companyId } });
    if (!existing) return defaultPhase2Settings();
    return {
      labourTargetPct: decimal(existing.labourTargetPct),
      employerContributionPct: decimal(existing.employerContributionPct),
      monthlyHours: decimal(existing.monthlyHours),
      weeklyHourLimit: decimal(existing.weeklyHourLimit),
      yearlyOvertimeLimit: existing.yearlyOvertimeLimit,
      collectiveAgreementOvertime: existing.collectiveAgreementOvertime,
      orderHorizonDays: existing.orderHorizonDays,
      commissionAlertPp: decimal(existing.commissionAlertPp),
    };
  } catch (error) {
    if (isMissingRelation(error)) return defaultPhase2Settings();
    throw error;
  }
}

export async function savePhase2Settings(actor: CurrentUser, input: Record<string, unknown>): Promise<Phase2SettingsView> {
  const current = await loadPhase2Settings(actor.companyId);
  const next: Phase2SettingsView = {
    labourTargetPct: clampPct(input.labourTargetPct, current.labourTargetPct),
    employerContributionPct: clampPct(input.employerContributionPct, current.employerContributionPct),
    monthlyHours: clampNumber(input.monthlyHours, current.monthlyHours, 80, 250),
    weeklyHourLimit: clampNumber(input.weeklyHourLimit, current.weeklyHourLimit, 40, 60),
    yearlyOvertimeLimit: Math.round(clampNumber(input.yearlyOvertimeLimit, current.yearlyOvertimeLimit, 0, 250)),
    collectiveAgreementOvertime: input.collectiveAgreementOvertime === true || input.collectiveAgreementOvertime === "on" || input.collectiveAgreementOvertime === "true",
    orderHorizonDays: Math.round(clampNumber(input.orderHorizonDays, current.orderHorizonDays, 1, 21)),
    commissionAlertPp: clampNumber(input.commissionAlertPp, current.commissionAlertPp, 0.1, 20),
  };
  await prisma.phase2Settings.upsert({
    where: { companyId: actor.companyId },
    create: { companyId: actor.companyId, ...settingsData(next), updatedAt: new Date() },
    update: { ...settingsData(next), updatedAt: new Date() },
  });
  return next;
}

function settingsData(settings: Phase2SettingsView) {
  return {
    labourTargetPct: settings.labourTargetPct.toFixed(2),
    employerContributionPct: settings.employerContributionPct.toFixed(2),
    monthlyHours: settings.monthlyHours.toFixed(2),
    weeklyHourLimit: settings.weeklyHourLimit.toFixed(2),
    yearlyOvertimeLimit: settings.yearlyOvertimeLimit,
    collectiveAgreementOvertime: settings.collectiveAgreementOvertime,
    orderHorizonDays: settings.orderHorizonDays,
    commissionAlertPp: settings.commissionAlertPp.toFixed(2),
  };
}

function clampPct(value: unknown, fallback: number): number {
  return clampNumber(value, fallback, 1, 90);
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export async function loadDateOfBirthMap(companyId: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    const rows = await prisma.employeeWorkProfile.findMany({
      where: { companyId, dateOfBirth: { not: null } },
      select: { userId: true, dateOfBirth: true },
    });
    for (const row of rows) {
      if (row.dateOfBirth) map.set(row.userId, row.dateOfBirth.toISOString().slice(0, 10));
    }
  } catch (error) {
    if (!isMissingRelation(error)) throw error;
  }
  return map;
}

export async function saveDateOfBirth(actor: CurrentUser, userId: string, dateOfBirth: string | null) {
  try {
    if (!dateOfBirth) {
      await prisma.employeeWorkProfile.deleteMany({ where: { companyId: actor.companyId, userId } });
      return;
    }
    await prisma.employeeWorkProfile.upsert({
      where: { userId },
      create: { companyId: actor.companyId, userId, dateOfBirth: new Date(`${dateOfBirth}T00:00:00.000Z`), updatedAt: new Date() },
      update: { dateOfBirth: new Date(`${dateOfBirth}T00:00:00.000Z`), updatedAt: new Date() },
    });
  } catch (error) {
    if (isMissingRelation(error)) return;
    throw error;
  }
}

export async function loadDateOfBirth(companyId: string, userId: string): Promise<string> {
  try {
    const row = await prisma.employeeWorkProfile.findFirst({
      where: { companyId, userId },
      select: { dateOfBirth: true },
    });
    return row?.dateOfBirth ? row.dateOfBirth.toISOString().slice(0, 10) : "";
  } catch (error) {
    if (isMissingRelation(error)) return "";
    throw error;
  }
}

export async function loadParMap(companyId: string): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  try {
    const rows = await prisma.inventoryParLevel.findMany({ where: { companyId }, select: { itemId: true, parQuantity: true } });
    for (const row of rows) map.set(row.itemId, decimal(row.parQuantity));
  } catch (error) {
    if (!isMissingRelation(error)) throw error;
  }
  return map;
}

export async function saveParLevel(actor: CurrentUser, itemId: string, locationId: string, parQuantity: number | null) {
  try {
    if (parQuantity === null || parQuantity <= 0) {
      await prisma.inventoryParLevel.deleteMany({ where: { companyId: actor.companyId, itemId } });
      return;
    }
    await prisma.inventoryParLevel.upsert({
      where: { itemId },
      create: {
        companyId: actor.companyId,
        locationId,
        itemId,
        parQuantity: parQuantity.toFixed(3),
        updatedAt: new Date(),
      },
      update: { parQuantity: parQuantity.toFixed(3), locationId, updatedAt: new Date() },
    });
  } catch (error) {
    if (isMissingRelation(error)) return;
    throw error;
  }
}
