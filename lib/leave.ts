import "server-only";
import type { LeaveStatus, LeaveType, Prisma } from "@prisma/client";
import { writeAudit } from "@/lib/audit";
import type { CurrentUser } from "@/lib/auth";
import { parseDateOnly } from "@/lib/employee-input";
import {
  canCancelLeave,
  canDecideLeave,
  canManageLeave,
  canReadLeaveAttachment,
  canReadLeaveRequest,
  canSeeTeamLeave,
  leaveLocationAllowed,
} from "@/lib/leave-access";
import {
  DEFAULT_ANNUAL_LEAVE_DAYS,
  LEAVE_TYPE_LABELS,
  attendanceDaysForLeave,
  calendarDaysInclusive,
  clipNote,
  computeLeaveBalance,
  countWorkingDays,
  findLeaveOverlapWarnings,
  isLeaveType,
  isSupportedLeaveDate,
  rangesOverlap,
  shiftKindForLeave,
  workingDaysInYear,
  type LeaveBalanceView,
  type LeaveOverlapWarning,
  type LeaveStatusName,
  type LeaveTypeName,
} from "@/lib/leave-rules";
import { membershipLocationWhere } from "@/lib/membership-locations";
import { combineDateAndTime, zagrebDay } from "@/lib/ops-rules";
import { prisma } from "@/lib/prisma";

export class LeaveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LeaveError";
  }
}

const leaveSelect = {
  id: true,
  companyId: true,
  locationId: true,
  userId: true,
  type: true,
  startDate: true,
  endDate: true,
  workingDays: true,
  calendarDays: true,
  note: true,
  status: true,
  decisionNote: true,
  decidedAt: true,
  cancelledAt: true,
  fileName: true,
  storagePath: true,
  mimeType: true,
  sizeBytes: true,
  createdAt: true,
  location: { select: { id: true, name: true } },
  user: { select: { id: true, fullName: true, jobTitle: true } },
  decidedBy: { select: { fullName: true } },
} satisfies Prisma.LeaveRequestSelect;

export type LeaveRecord = Prisma.LeaveRequestGetPayload<{ select: typeof leaveSelect }>;

export type SerializedLeave = {
  id: string;
  locationId: string;
  locationName: string;
  userId: string;
  employeeName: string;
  jobTitle: string | null;
  type: LeaveTypeName;
  startDate: string;
  endDate: string;
  workingDays: number;
  calendarDays: number;
  note: string | null;
  status: LeaveStatusName;
  decisionNote: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  fileName: string | null;
  hasAttachment: boolean;
  createdAt: string;
};

function isoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function locationGuard(actor: CurrentUser, locationId: string) {
  if (!leaveLocationAllowed(actor, locationId)) throw new LeaveError("Lokacija nije u vašem opsegu.");
}

async function companyLocation(actor: CurrentUser, locationId: string) {
  const location = await prisma.location.findFirst({
    where: { id: locationId, companyId: actor.companyId, isActive: true },
    select: { id: true, name: true },
  });
  if (!location) throw new LeaveError("Lokacija nije dostupna.");
  locationGuard(actor, location.id);
  return location;
}

function serializeLeave(row: LeaveRecord, actor: CurrentUser): SerializedLeave | null {
  if (!canReadLeaveRequest(actor, row)) return null;
  const own = row.userId === actor.id;
  const manager = canSeeTeamLeave(actor.role);
  return {
    id: row.id,
    locationId: row.locationId,
    locationName: row.location.name,
    userId: row.userId,
    employeeName: row.user.fullName,
    jobTitle: row.user.jobTitle,
    type: row.type,
    startDate: isoDate(row.startDate),
    endDate: isoDate(row.endDate),
    workingDays: row.workingDays,
    calendarDays: row.calendarDays,
    note: own || manager ? row.note : null,
    status: row.status,
    decisionNote: own || manager ? row.decisionNote : null,
    decidedByName: manager ? row.decidedBy?.fullName ?? null : null,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    fileName: own || manager ? row.fileName : null,
    hasAttachment: Boolean(row.storagePath) && (own || manager),
    createdAt: row.createdAt.toISOString(),
  };
}

function leaveScope(actor: CurrentUser, locationId?: string): Prisma.LeaveRequestWhereInput {
  if (locationId) locationGuard(actor, locationId);
  if (!canSeeTeamLeave(actor.role)) return { companyId: actor.companyId, userId: actor.id };
  if (locationId) return { companyId: actor.companyId, locationId };
  if (actor.managesAllLocations) return { companyId: actor.companyId };
  return { companyId: actor.companyId, locationId: { in: actor.locationIds.length ? actor.locationIds : ["___none___"] } };
}

export async function leaveLocations(actor: CurrentUser) {
  return prisma.location.findMany({
    where: {
      companyId: actor.companyId,
      isActive: true,
      ...(actor.managesAllLocations ? {} : { id: { in: actor.locationIds } }),
    },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

export async function listLeaveRequests(actor: CurrentUser, locationId?: string) {
  const rows = await prisma.leaveRequest.findMany({
    where: leaveScope(actor, locationId),
    select: leaveSelect,
    orderBy: [{ status: "asc" }, { startDate: "desc" }],
  });
  return rows.flatMap((row) => {
    const serialized = serializeLeave(row, actor);
    return serialized ? [serialized] : [];
  });
}

export async function getLeaveRequest(actor: CurrentUser, id: string) {
  const row = await prisma.leaveRequest.findFirst({
    where: { id, companyId: actor.companyId },
    select: leaveSelect,
  });
  if (!row) return null;
  return serializeLeave(row, actor);
}

export async function getLeaveAttachment(actor: CurrentUser, id: string) {
  const row = await prisma.leaveRequest.findFirst({
    where: { id, companyId: actor.companyId },
    select: leaveSelect,
  });
  if (!row || !canReadLeaveAttachment(actor, row) || !row.storagePath || !row.fileName || !row.mimeType) return null;
  return row;
}

async function overlappingRequest(companyId: string, userId: string, startDate: string, endDate: string, ignoreId?: string) {
  const rows = await prisma.leaveRequest.findMany({
    where: {
      companyId,
      userId,
      status: { in: ["PENDING", "APPROVED"] },
      ...(ignoreId ? { id: { not: ignoreId } } : {}),
    },
    select: { id: true, startDate: true, endDate: true },
  });
  return rows.find((row) => rangesOverlap(
    { startDate, endDate },
    { startDate: isoDate(row.startDate), endDate: isoDate(row.endDate) },
  ));
}

export async function createLeaveRequest(
  actor: CurrentUser,
  input: {
    locationId: string;
    type: string;
    startDate: string;
    endDate: string;
    note?: string;
    fileName?: string | null;
    storagePath?: string | null;
    mimeType?: string | null;
    sizeBytes?: number | null;
  },
) {
  if (!isLeaveType(input.type)) throw new LeaveError("Vrsta zahtjeva nije ispravna.");
  if (!isSupportedLeaveDate(input.startDate) || !isSupportedLeaveDate(input.endDate)) {
    throw new LeaveError("Datum nije ispravan. Koristite oblik YYYY-MM-DD.");
  }
  if (input.startDate > input.endDate) throw new LeaveError("Datum od je nakon datuma do.");
  const calendarDays = calendarDaysInclusive(input.startDate, input.endDate);
  if (calendarDays < 1 || calendarDays > 366) throw new LeaveError("Raspon datuma nije podržan.");
  const location = await companyLocation(actor, input.locationId);
  const membership = await prisma.membership.findFirst({
    where: { userId: actor.id, companyId: actor.companyId, status: "ACTIVE" },
    select: { userId: true },
  });
  if (!membership) throw new LeaveError("Članstvo nije aktivno.");
  if (await overlappingRequest(actor.companyId, actor.id, input.startDate, input.endDate)) {
    throw new LeaveError("Već postoji zahtjev koji se preklapa s tim razdobljem.");
  }
  const workingDays = countWorkingDays(input.startDate, input.endDate);
  if (input.type === "GO" && workingDays < 1) throw new LeaveError("Godišnji odmor mora obuhvatiti barem jedan radni dan.");
  if (input.type === "GO") {
    const year = Number(input.startDate.slice(0, 4));
    const balance = await loadLeaveBalance(actor, actor.id, year);
    const needed = workingDaysInYear(input.startDate, input.endDate, year);
    if (needed > balance.remainingDays) {
      throw new LeaveError("Nemate dovoljno preostalih dana godišnjeg odmora.");
    }
  }
  const created = await prisma.leaveRequest.create({
    data: {
      companyId: actor.companyId,
      locationId: location.id,
      userId: actor.id,
      type: input.type,
      startDate: parseDateOnly(input.startDate) ?? new Date(`${input.startDate}T00:00:00.000Z`),
      endDate: parseDateOnly(input.endDate) ?? new Date(`${input.endDate}T00:00:00.000Z`),
      workingDays,
      calendarDays,
      note: clipNote(input.note),
      fileName: input.fileName ?? null,
      storagePath: input.storagePath ?? null,
      mimeType: input.mimeType ?? null,
      sizeBytes: input.sizeBytes ?? null,
    },
    select: { id: true },
  });
  await writeAudit(
    actor,
    "LEAVE_CREATE",
    "LeaveRequest",
    created.id,
    `Predan zahtjev ${LEAVE_TYPE_LABELS[input.type]} ${input.startDate}–${input.endDate}.`,
  );
  return created;
}

async function loadManagedRequest(actor: CurrentUser, id: string) {
  const row = await prisma.leaveRequest.findFirst({
    where: { id, companyId: actor.companyId },
    select: { ...leaveSelect, syncDays: { select: { id: true, shiftId: true, createdShift: true } } },
  });
  if (!row) throw new LeaveError("Zahtjev nije pronađen.");
  locationGuard(actor, row.locationId);
  return row;
}

async function syncApprovedLeave(actor: CurrentUser, request: {
  id: string;
  userId: string;
  locationId: string;
  type: LeaveType;
  startDate: Date;
  endDate: Date;
}) {
  const start = isoDate(request.startDate);
  const end = isoDate(request.endDate);
  const days = attendanceDaysForLeave(request.type, start, end);
  const kind = shiftKindForLeave(request.type);
  for (const day of days) {
    const existingSync = await prisma.leaveSyncDay.findUnique({
      where: { leaveRequestId_workDate: { leaveRequestId: request.id, workDate: new Date(`${day}T00:00:00.000Z`) } },
    });
    if (existingSync) continue;
    const dayStart = combineDateAndTime(day, "00:00");
    const dayEnd = combineDateAndTime(day, "23:59");
    if (!dayStart || !dayEnd) continue;
    const existing = await prisma.shift.findFirst({
      where: {
        companyId: actor.companyId,
        userId: request.userId,
        kind,
        startsAt: { gte: new Date(`${day}T00:00:00.000Z`), lt: new Date(`${day}T23:59:59.999Z`) },
      },
      select: { id: true },
    });
    let shiftId = existing?.id ?? null;
    let createdShift = false;
    if (!shiftId) {
      const created = await prisma.shift.create({
        data: {
          companyId: actor.companyId,
          locationId: request.locationId,
          userId: request.userId,
          startsAt: dayStart,
          endsAt: dayEnd,
          kind,
          notes: `Zahtjev ${request.type}`,
          createdById: actor.id,
        },
        select: { id: true },
      });
      shiftId = created.id;
      createdShift = true;
    }
    await prisma.leaveSyncDay.create({
      data: {
        leaveRequestId: request.id,
        shiftId,
        workDate: new Date(`${day}T00:00:00.000Z`),
        createdShift,
      },
    });
  }
  await writeAudit(
    actor,
    "LEAVE_SYNC",
    "LeaveRequest",
    request.id,
    `Sinkronizirane oznake odsutnosti ${request.type} za ${days.length} dana.`,
  );
}

async function revertApprovedLeave(actor: CurrentUser, requestId: string) {
  const syncDays = await prisma.leaveSyncDay.findMany({
    where: { leaveRequestId: requestId },
    select: { id: true, shiftId: true, createdShift: true },
  });
  const createdIds = syncDays.filter((row) => row.createdShift && row.shiftId).map((row) => row.shiftId!) ;
  if (createdIds.length > 0) {
    await prisma.shift.deleteMany({ where: { id: { in: createdIds }, companyId: actor.companyId } });
  }
  await prisma.leaveSyncDay.deleteMany({ where: { leaveRequestId: requestId } });
  await writeAudit(
    actor,
    "LEAVE_REVERT",
    "LeaveRequest",
    requestId,
    `Uklonjene sinkronizirane oznake odsutnosti (${createdIds.length}).`,
  );
}

export async function decideLeaveRequest(actor: CurrentUser, id: string, approve: boolean, decisionNote?: string) {
  if (!canManageLeave(actor.role)) throw new LeaveError("Nemate ovlast za odobravanje zahtjeva.");
  const row = await loadManagedRequest(actor, id);
  if (!canDecideLeave(actor, row)) throw new LeaveError("Nemate ovlast za ovaj zahtjev.");
  if (row.status !== "PENDING") throw new LeaveError("Zahtjev više nije na čekanju.");
  const status: LeaveStatus = approve ? "APPROVED" : "REJECTED";
  await prisma.leaveRequest.update({
    where: { id: row.id },
    data: {
      status,
      decisionNote: clipNote(decisionNote),
      decidedById: actor.id,
      decidedAt: new Date(),
    },
  });
  if (approve) await syncApprovedLeave(actor, row);
  await writeAudit(
    actor,
    approve ? "LEAVE_APPROVE" : "LEAVE_REJECT",
    "LeaveRequest",
    row.id,
    `${approve ? "Odobren" : "Odbijen"} zahtjev ${row.type} za ${row.user.fullName}.`,
  );
}

export async function cancelLeaveRequest(actor: CurrentUser, id: string) {
  const row = await loadManagedRequest(actor, id);
  if (!canCancelLeave(actor, row) && row.userId !== actor.id) throw new LeaveError("Nemate ovlast za otkazivanje.");
  if (row.userId !== actor.id && !canManageLeave(actor.role)) throw new LeaveError("Nemate ovlast za otkazivanje.");
  if (row.status !== "PENDING" && row.status !== "APPROVED") throw new LeaveError("Zahtjev se više ne može otkazati.");
  if (row.userId === actor.id && row.status === "APPROVED" && !canManageLeave(actor.role)) {
    throw new LeaveError("Odobreni zahtjev može otkazati samo vlasnik ili voditelj.");
  }
  if (row.status === "APPROVED") await revertApprovedLeave(actor, row.id);
  await prisma.leaveRequest.update({
    where: { id: row.id },
    data: { status: "CANCELLED", cancelledById: actor.id, cancelledAt: new Date() },
  });
  await writeAudit(actor, "LEAVE_CANCEL", "LeaveRequest", row.id, `Otkazan zahtjev ${row.type} za ${row.user.fullName}.`);
}

export async function loadLeaveBalance(actor: CurrentUser, userId: string, year: number): Promise<LeaveBalanceView> {
  if (userId !== actor.id && !canSeeTeamLeave(actor.role)) throw new LeaveError("Nemate ovlast za tuđe stanje godišnjeg.");
  const stored = await prisma.leaveBalance.findUnique({
    where: { companyId_userId_year: { companyId: actor.companyId, userId, year } },
  });
  const requests = await prisma.leaveRequest.findMany({
    where: {
      companyId: actor.companyId,
      userId,
      type: "GO",
      status: { in: ["PENDING", "APPROVED"] },
    },
    select: { type: true, status: true, startDate: true, endDate: true },
  });
  return computeLeaveBalance({
    year,
    entitlementDays: stored?.entitlementDays ?? DEFAULT_ANNUAL_LEAVE_DAYS,
    carryoverDays: stored?.carryoverDays ?? 0,
    requests: requests.map((row) => ({
      type: row.type,
      status: row.status,
      startDate: isoDate(row.startDate),
      endDate: isoDate(row.endDate),
    })),
  });
}

export async function listTeamLeaveBalances(actor: CurrentUser, year: number, locationId?: string) {
  if (!canSeeTeamLeave(actor.role)) throw new LeaveError("Nemate ovlast za pregled tima.");
  const memberships = await prisma.membership.findMany({
    where: {
      companyId: actor.companyId,
      status: "ACTIVE",
      ...(locationId
        ? membershipLocationWhere([locationId])
        : actor.managesAllLocations
          ? {}
          : membershipLocationWhere(actor.locationIds)),
    },
    select: {
      role: true,
      user: { select: { id: true, fullName: true, jobTitle: true } },
    },
  });
  const seen = new Set<string>();
  const rows = [];
  for (const membership of memberships) {
    if (seen.has(membership.user.id)) continue;
    seen.add(membership.user.id);
    const balance = await loadLeaveBalance(actor, membership.user.id, year);
    rows.push({
      userId: membership.user.id,
      fullName: membership.user.fullName,
      jobTitle: membership.user.jobTitle,
      role: membership.role,
      ...balance,
    });
  }
  return rows.sort((a, b) => a.fullName.localeCompare(b.fullName, "hr"));
}

export async function saveLeaveBalance(
  actor: CurrentUser,
  input: { userId: string; year: number; entitlementDays: number; carryoverDays: number },
) {
  if (!canManageLeave(actor.role)) throw new LeaveError("Nemate ovlast za izmjenu stanja godišnjeg.");
  const membership = await prisma.membership.findFirst({
    where: { userId: input.userId, companyId: actor.companyId, status: "ACTIVE" },
    select: { userId: true, locationId: true, locations: { select: { locationId: true } } },
  });
  if (!membership) throw new LeaveError("Zaposlenik nije pronađen.");
  const saved = await prisma.leaveBalance.upsert({
    where: { companyId_userId_year: { companyId: actor.companyId, userId: input.userId, year: input.year } },
    create: {
      companyId: actor.companyId,
      userId: input.userId,
      year: input.year,
      entitlementDays: input.entitlementDays,
      carryoverDays: input.carryoverDays,
    },
    update: {
      entitlementDays: input.entitlementDays,
      carryoverDays: input.carryoverDays,
    },
  });
  await writeAudit(
    actor,
    "LEAVE_BALANCE",
    "LeaveBalance",
    saved.id,
    `Ažurirano stanje godišnjeg za ${input.year}: ${input.entitlementDays}+${input.carryoverDays}.`,
  );
  return saved;
}

export async function leaveOverlapWarnings(actor: CurrentUser, locationId?: string): Promise<LeaveOverlapWarning[]> {
  if (!canSeeTeamLeave(actor.role)) return [];
  const rows = await prisma.leaveRequest.findMany({
    where: {
      ...leaveScope(actor, locationId),
      status: { in: ["PENDING", "APPROVED"] },
    },
    select: {
      id: true,
      userId: true,
      type: true,
      status: true,
      startDate: true,
      endDate: true,
      user: {
        select: {
          fullName: true,
          jobTitle: true,
          memberships: { where: { companyId: actor.companyId, status: "ACTIVE" }, select: { role: true }, take: 1 },
        },
      },
    },
  });
  return findLeaveOverlapWarnings(rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    fullName: row.user.fullName,
    role: row.user.memberships[0]?.role ?? "EMPLOYEE",
    jobTitle: row.user.jobTitle,
    type: row.type,
    startDate: isoDate(row.startDate),
    endDate: isoDate(row.endDate),
    status: row.status,
  })));
}

export async function pendingLeaveCount(actor: CurrentUser): Promise<number> {
  if (!canSeeTeamLeave(actor.role)) return 0;
  return prisma.leaveRequest.count({
    where: { ...leaveScope(actor), status: "PENDING" },
  });
}

export function currentLeaveYear(now = new Date()): number {
  return Number(zagrebDay(now).slice(0, 4));
}
