import "server-only";
import type { ShiftKind, TimeEntryKind } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth";
import type { AttendanceEmployee, AttendanceLog, AttendanceMark, ShiftBadge } from "@/lib/hours-view";
import { prisma } from "@/lib/prisma";
import { attendanceMembershipWhere, attendanceRecordWhere } from "@/lib/hours-access";
import { assignedLocations, locationNamesLabel } from "@/lib/membership-locations";
import { addIsoDays, minutesBetween, zagrebDay } from "@/lib/ops-rules";

const ROLE_RANK = { EMPLOYEE: 1, MANAGER: 2, ADMIN: 3, OWNER: 4 } as const;

export async function loadAttendance(actor: CurrentUser, from: string, to: string, locationId?: string) {
  const start = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${addIsoDays(to, 1)}T00:00:00.000Z`);
  const membershipScope = attendanceMembershipWhere(actor, locationId);
  const recordScope = attendanceRecordWhere(actor, locationId);
  const [memberships, entries, shifts] = await Promise.all([
    prisma.membership.findMany({
      where: {
        companyId: actor.companyId,
        status: "ACTIVE",
        ...membershipScope,
      },
      select: {
        role: true,
        locationId: true,
        location: { select: { name: true } },
        locations: { select: { locationId: true, location: { select: { id: true, name: true } } } },
        user: { select: { id: true, fullName: true, jobTitle: true } },
      },
    }),
    prisma.timeEntry.findMany({
      where: {
        companyId: actor.companyId,
        startedAt: { gte: start, lt: end },
        ...recordScope,
      },
      select: {
        id: true,
        userId: true,
        locationId: true,
        kind: true,
        startedAt: true,
        endedAt: true,
        note: true,
        user: { select: { fullName: true } },
        location: { select: { name: true } },
      },
      orderBy: { startedAt: "asc" },
    }),
    prisma.shift.findMany({
      where: {
        companyId: actor.companyId,
        startsAt: { gte: start, lt: end },
        kind: { not: "WORK" },
        ...recordScope,
      },
      select: { userId: true, startsAt: true, kind: true },
    }),
  ]);

  const byId = new Map<string, AttendanceEmployee & { rank: number }>();
  for (const membership of memberships) {
    const rank = ROLE_RANK[membership.role];
    const current = byId.get(membership.user.id);
    const assigned = assignedLocations(membership, membership.location?.name ?? "Bez lokacije");
    const locationName = assigned.length > 0 ? locationNamesLabel(assigned) : membership.location?.name ?? null;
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

  const logs = entries.map(mapEntry);
  const marks = shifts.flatMap((shift) => {
    const code = badgeForShift(shift.kind);
    if (!code) return [];
    const mark: AttendanceMark = { userId: shift.userId, date: zagrebDay(shift.startsAt), code };
    return [mark];
  });
  return { companyId: actor.companyId, from, to, employees, logs, marks };
}

export function mapEntry(entry: {
  id: string;
  userId: string;
  locationId: string;
  kind: TimeEntryKind;
  startedAt: Date;
  endedAt: Date | null;
  note: string | null;
  user: { fullName: string };
  location: { name: string };
}): AttendanceLog {
  const minutes = entry.endedAt ? minutesBetween(entry.startedAt, entry.endedAt) : 0;
  return {
    id: entry.id,
    userId: entry.userId,
    employeeName: entry.user.fullName,
    locationId: entry.locationId,
    locationName: entry.location.name,
    date: zagrebDay(entry.startedAt),
    startTime: clockInZagreb(entry.startedAt),
    endTime: entry.endedAt ? clockInZagreb(entry.endedAt) : null,
    minutes,
    hours: Math.round((minutes / 60) * 100) / 100,
    note: entry.note,
    kind: entry.kind,
    open: entry.endedAt === null,
    breakMinutes: 0,
    shiftCode: null,
  };
}

function badgeForShift(kind: ShiftKind): ShiftBadge | null {
  if (kind === "ANNUAL_LEAVE") return "GO";
  if (kind === "SICK") return "BO";
  if (kind === "DAY_OFF") return "SL";
  if (kind === "UNPAID_LEAVE") return "NP";
  return null;
}

function clockInZagreb(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Zagreb",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  return `${hour.slice(-2)}:${minute.slice(-2)}`;
}
