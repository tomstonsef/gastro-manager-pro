import type { UserRole } from "@prisma/client";
import { canManageEmployees } from "@/lib/permissions";
import type { LeaveTypeName } from "@/lib/leave-rules";

export type LeaveActor = {
  id: string;
  role: UserRole;
  companyId: string;
  locationIds: string[];
  managesAllLocations: boolean;
};

export type LeaveVisibleRecord = {
  userId: string;
  locationId: string;
  type: LeaveTypeName | string;
  note?: string | null;
  decisionNote?: string | null;
  fileName?: string | null;
  storagePath?: string | null;
};

export function canManageLeave(role: UserRole): boolean {
  return canManageEmployees(role);
}

export function canSeeTeamLeave(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function leaveLocationAllowed(actor: LeaveActor, locationId: string): boolean {
  if (actor.managesAllLocations) return true;
  return actor.locationIds.includes(locationId);
}

export function canReadLeaveRequest(actor: LeaveActor, request: LeaveVisibleRecord): boolean {
  if (request.userId === actor.id) return true;
  if (!canSeeTeamLeave(actor.role)) return false;
  return leaveLocationAllowed(actor, request.locationId);
}

export function canReadLeaveAttachment(actor: LeaveActor, request: LeaveVisibleRecord): boolean {
  if (!request.storagePath) return false;
  if (request.userId === actor.id) return true;
  return canSeeTeamLeave(actor.role) && leaveLocationAllowed(actor, request.locationId);
}

export function canDecideLeave(actor: LeaveActor, request: LeaveVisibleRecord): boolean {
  return canManageLeave(actor.role) && leaveLocationAllowed(actor, request.locationId);
}

export function canCancelLeave(actor: LeaveActor, request: LeaveVisibleRecord & { status: string }): boolean {
  if (request.status === "CANCELLED" || request.status === "REJECTED") return false;
  if (request.userId === actor.id && (request.status === "PENDING" || request.status === "APPROVED")) return true;
  return canDecideLeave(actor, request);
}

/** Employees never see another worker's sick leave, notes, reasons or certificates. */
export function redactLeaveForActor<T extends LeaveVisibleRecord>(actor: LeaveActor, request: T): T | null {
  if (!canReadLeaveRequest(actor, request)) return null;
  if (canSeeTeamLeave(actor.role) || request.userId === actor.id) return request;
  return null;
}

export function employeeSafeTeamMark(request: { type: string; userId: string }, actorId: string): { type: string } | null {
  if (request.userId === actorId) return { type: request.type };
  if (request.type === "BO") return null;
  return { type: "ODSUTAN" };
}
