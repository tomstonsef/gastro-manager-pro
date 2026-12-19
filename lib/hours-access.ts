import type { UserRole } from "@prisma/client";
import { membershipLocationWhere } from "@/lib/membership-locations";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageEmployees } from "@/lib/permissions";

export type AttendanceActor = {
  id: string;
  role: UserRole;
  locationIds: string[];
  managesAllLocations: boolean;
};

export const HISTORICAL_HOURS_MESSAGE =
  "Prošle evidencije sati i prekovremenog rada može mijenjati samo vlasnik ili voditelj.";

/** Employees only ever see their own attendance, notes and leave marks. */
export function attendanceOwnOnly(actor: AttendanceActor): boolean {
  return !canManageEmployees(actor.role);
}

/**
 * Location ids that attendance queries must apply.
 * `null` means the actor may see every location in the company.
 * An empty array means the request is outside the actor's scope.
 */
export function attendanceLocationIds(actor: AttendanceActor, requested?: string): string[] | null {
  const locationId = requested?.trim() || undefined;
  if (locationId) {
    if (!actor.managesAllLocations && !actor.locationIds.includes(locationId)) return [];
    return [locationId];
  }
  if (actor.managesAllLocations) return null;
  return actor.locationIds;
}

export function attendanceMembershipWhere(actor: AttendanceActor, requested?: string) {
  const locationIds = attendanceLocationIds(actor, requested);
  return {
    ...(attendanceOwnOnly(actor) ? { userId: actor.id } : {}),
    ...(locationIds ? membershipLocationWhere(locationIds) : {}),
  };
}

export function attendanceRecordWhere(actor: AttendanceActor, requested?: string) {
  const locationIds = attendanceLocationIds(actor, requested);
  return {
    ...(attendanceOwnOnly(actor) ? { userId: actor.id } : {}),
    ...(locationIds ? { locationId: { in: locationIds.length ? locationIds : ["___none___"] } } : {}),
  };
}

export function isHistoricalWorkDay(dateIso: string, todayIso: string): boolean {
  return dateIso < todayIso;
}

/** Employees may correct only today's hours. Past days stay with OWNER/MANAGER. */
export function employeeMayMutateWorkDate(dateIso: string, todayIso: string): boolean {
  return dateIso === todayIso;
}

export function canMutateTimeEntry(
  actor: { id: string; role: UserRole },
  entry: { userId: string; startedAt: Date },
  now = new Date(),
): boolean {
  if (canManageEmployees(actor.role)) return true;
  if (actor.id !== entry.userId) return false;
  return employeeMayMutateWorkDate(zagrebDay(entry.startedAt), zagrebDay(now));
}
