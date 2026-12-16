import "server-only";
import type { Prisma, WorkLogStatus as DbStatus } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth";
import {
  daysBetween,
  formatHours,
  formatLong,
  isoToUtcDate,
  parseISODate,
  roundHours,
  type HoursEmployeeDto,
  type HoursLogDto,
  type HoursRangeResponse,
  type ParsedWorkLog,
  type ShiftCode,
  type WorkLogStatus,
} from "@/lib/hours-calendar";
import { canEditWorkLog, canManageWorkHours } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export class HoursError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "HoursError";
    this.status = status;
  }
}

const logSelect = {
  id: true,
  userId: true,
  locationId: true,
  workDate: true,
  startTime: true,
  endTime: true,
  breakMinutes: true,
  hours: true,
  note: true,
  shiftCode: true,
  status: true,
  user: { select: { fullName: true } },
} satisfies Prisma.WorkLogSelect;

type LogRow = Prisma.WorkLogGetPayload<{ select: typeof logSelect }>;

const ROLE_RANK = { EMPLOYEE: 1, MANAGER: 2, ADMIN: 3, OWNER: 4 } as const;

export async function loadHours(actor: CurrentUser, from: string, to: string): Promise<HoursRangeResponse> {
  if (!parseISODate(from) || !parseISODate(to) || from > to || daysBetween(from, to) > 92) {
    throw new HoursError("Raspon datuma nije ispravan.");
  }
  const [memberships, rows] = await Promise.all([
    prisma.membership.findMany({
      where: { companyId: actor.companyId, status: "ACTIVE" },
      select: {
        role: true,
        location: { select: { name: true } },
        user: { select: { id: true, fullName: true, jobTitle: true } },
      },
    }),
    prisma.workLog.findMany({
      where: {
        companyId: actor.companyId,
        workDate: { gte: isoToUtcDate(from), lte: isoToUtcDate(to) },
      },
      select: logSelect,
      orderBy: [{ workDate: "asc" }, { user: { fullName: "asc" } }],
    }),
  ]);

  const byId = new Map<string, HoursEmployeeDto & { rank: number }>();
  for (const membership of memberships) {
    const rank = ROLE_RANK[membership.role];
    const locationName = membership.location?.name ?? null;
    const current = byId.get(membership.user.id);
    if (!current) {
      byId.set(membership.user.id, {
        id: membership.user.id,
        fullName: membership.user.fullName,
        jobTitle: membership.user.jobTitle,
        locationName,
        role: membership.role,
        rank,
      });
      continue;
    }
    if (rank > current.rank) {
      current.role = membership.role;
      current.rank = rank;
      if (locationName) current.locationName = locationName;
    } else if (!current.locationName && locationName) {
      current.locationName = locationName;
    }
  }

  const employees = [...byId.values()]
    .map(({ rank: _rank, ...employee }) => employee)
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "hr") || a.id.localeCompare(b.id));

  return { companyId: actor.companyId, from, to, employees, logs: rows.map(mapLog) };
}

export async function saveWorkLog(
  actor: CurrentUser,
  input: { id?: string; userId?: string; date?: string; fields: ParsedWorkLog },
): Promise<{ log: HoursLogDto; created: boolean }> {
  if (input.id) {
    const existing = await findCompanyLog(actor.companyId, input.id);
    assertCanEdit(actor, existing);
    const status = resolveStatus(actor, existing.status, input.fields.status);
    const log = await writeLog(actor, existing, input.fields, status);
    return { log, created: false };
  }
  if (!input.date || !parseISODate(input.date)) throw new HoursError("Datum nije ispravan.");
  const userId = input.userId ?? actor.id;
  if (userId !== actor.id && !canManageWorkHours(actor.role)) {
    throw new HoursError("Možete upisivati samo vlastite sate.", 403);
  }
  const membership = await prisma.membership.findFirst({
    where: { companyId: actor.companyId, userId, status: "ACTIVE" },
    select: { locationId: true },
    orderBy: { updatedAt: "desc" },
  });
  if (!membership) throw new HoursError("Zaposlenik nije aktivan u ovoj tvrtki.", 404);
  const workDate = isoToUtcDate(input.date);
  const existing = await prisma.workLog.findUnique({
    where: { companyId_userId_workDate: { companyId: actor.companyId, userId, workDate } },
    select: { id: true, userId: true, status: true },
  });
  if (existing) {
    assertCanEdit(actor, existing);
    const status = resolveStatus(actor, existing.status, input.fields.status);
    const log = await writeLog(actor, existing, input.fields, status);
    return { log, created: false };
  }
  const status = resolveStatus(actor, null, input.fields.status);
  try {
    const log = await createLog(actor, { userId, workDate, locationId: membership.locationId }, input.fields, status);
    return { log, created: true };
  } catch (error) {
    if (!isUnique(error)) throw error;
    const winner = await prisma.workLog.findUnique({
      where: { companyId_userId_workDate: { companyId: actor.companyId, userId, workDate } },
      select: { id: true, userId: true, status: true },
    });
    if (!winner) throw error;
    assertCanEdit(actor, winner);
    const retryStatus = resolveStatus(actor, winner.status, input.fields.status);
    const log = await writeLog(actor, winner, input.fields, retryStatus);
    return { log, created: false };
  }
}

export async function deleteWorkLog(actor: CurrentUser, id: string): Promise<void> {
  const existing = await findCompanyLog(actor.companyId, id);
  if (!canEditWorkLog(actor, existing)) {
    if (actor.id === existing.userId && existing.status === "APPROVED") {
      throw new HoursError("Odobrenu evidenciju može obrisati vlasnik ili voditelj.", 403);
    }
    throw new HoursError("Možete brisati samo vlastitu evidenciju.", 403);
  }
  const summary = `Obrisana evidencija sati: ${existing.user.fullName}, ${formatLong(asDate(existing.workDate))}, ${formatHours(asHours(existing.hours))}.`;
  await prisma.$transaction([
    prisma.workLog.delete({ where: { id: existing.id } }),
    prisma.auditLog.create({
      data: {
        companyId: actor.companyId,
        actorId: actor.id,
        action: "WORKLOG_DELETE",
        entityType: "WorkLog",
        entityId: existing.id,
        summary,
      },
    }),
  ]);
}

async function findCompanyLog(companyId: string, id: string) {
  const log = await prisma.workLog.findFirst({
    where: { id, companyId },
    select: { ...logSelect },
  });
  if (!log) throw new HoursError("Evidencija nije pronađena.", 404);
  return log;
}

function assertCanEdit(actor: CurrentUser, entry: { userId: string; status: DbStatus }) {
  if (canEditWorkLog(actor, entry)) return;
  if (actor.id === entry.userId && entry.status === "APPROVED") {
    throw new HoursError("Odobrenu evidenciju može mijenjati vlasnik ili voditelj.", 403);
  }
  throw new HoursError("Možete uređivati samo vlastitu evidenciju.", 403);
}

function resolveStatus(actor: CurrentUser, current: WorkLogStatus | null, requested?: WorkLogStatus): DbStatus {
  if (!canManageWorkHours(actor.role)) {
    if (requested === "APPROVED") throw new HoursError("Nemate ovlast odobriti evidenciju.", 403);
    return current ?? "DRAFT";
  }
  return requested ?? current ?? "DRAFT";
}

async function createLog(
  actor: CurrentUser,
  target: { userId: string; workDate: Date; locationId: string | null },
  fields: ParsedWorkLog,
  status: DbStatus,
) {
  const saved = await prisma.$transaction(async (tx) => {
    const row = await tx.workLog.create({
      data: {
        companyId: actor.companyId,
        userId: target.userId,
        locationId: target.locationId,
        workDate: target.workDate,
        ...fieldData(fields, status),
      },
      select: logSelect,
    });
    await tx.auditLog.create({ data: auditData(actor, row, "WORKLOG_CREATE", "Upisana") });
    return row;
  });
  return mapLog(saved);
}

async function writeLog(
  actor: CurrentUser,
  existing: { id: string },
  fields: ParsedWorkLog,
  status: DbStatus,
) {
  const saved = await prisma.$transaction(async (tx) => {
    const row = await tx.workLog.update({
      where: { id: existing.id },
      data: fieldData(fields, status),
      select: logSelect,
    });
    await tx.auditLog.create({ data: auditData(actor, row, "WORKLOG_UPDATE", "Ažurirana") });
    return row;
  });
  return mapLog(saved);
}

function fieldData(fields: ParsedWorkLog, status: DbStatus) {
  return {
    startTime: fields.startTime,
    endTime: fields.endTime,
    breakMinutes: fields.breakMinutes,
    hours: fields.hours,
    note: fields.note,
    shiftCode: fields.shiftCode,
    status,
  };
}

function auditData(actor: CurrentUser, row: LogRow, action: string, verb: string) {
  const code = row.shiftCode ? `, ${row.shiftCode}` : "";
  return {
    companyId: actor.companyId,
    actorId: actor.id,
    action,
    entityType: "WorkLog",
    entityId: row.id,
    summary: `${verb} evidencija sati: ${row.user.fullName}, ${formatLong(asDate(row.workDate))}, ${formatHours(asHours(row.hours))}${code}.`,
  };
}

function mapLog(row: LogRow): HoursLogDto {
  return {
    id: row.id,
    userId: row.userId,
    employeeName: row.user.fullName,
    date: asDate(row.workDate),
    startTime: row.startTime,
    endTime: row.endTime,
    breakMinutes: row.breakMinutes,
    hours: asHours(row.hours),
    note: row.note,
    shiftCode: asShiftCode(row.shiftCode),
    status: row.status,
    locationId: row.locationId,
  };
}

function asDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function asHours(value: { toString(): string }): number {
  return roundHours(Number(value.toString()));
}

function asShiftCode(value: string | null): ShiftCode | null {
  if (value === "R" || value === "GO" || value === "BO" || value === "SD" || value === "BL") return value;
  return null;
}

function isUnique(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "P2002";
}
