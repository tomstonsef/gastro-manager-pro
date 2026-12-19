import type { DocumentCategory, Prisma, UserRole } from "@prisma/client";
import { parseDateOnly } from "@/lib/employee-input";
import { membershipLocationWhere } from "@/lib/membership-locations";
import { addIsoDays, EXPIRY_WARNING_DAYS, zagrebDay } from "@/lib/ops-rules";
import { canManageEmployees } from "@/lib/permissions";

export type DocumentAccessActor = {
  id: string;
  role: UserRole;
  companyId: string;
  locationIds: string[];
  managesAllLocations: boolean;
};

export type DocumentAccessRecord = {
  companyId: string;
  userId: string | null;
  locationId: string | null;
  restrictedToOwnerManager: boolean;
};

/** Restricted archive rows stay with OWNER and MANAGER. ADMIN keeps existing archive access. */
export function canSeeRestrictedDocuments(role: UserRole): boolean {
  return role === "OWNER" || role === "MANAGER" || role === "ADMIN";
}

export function canSetRestrictedDocuments(role: UserRole): boolean {
  return canSeeRestrictedDocuments(role);
}

export function documentWhere(
  actor: DocumentAccessActor,
  filter: { q?: string; category?: DocumentCategory; expiring?: boolean },
): Prisma.DocumentWhereInput {
  const access: Prisma.DocumentWhereInput = { companyId: actor.companyId };
  if (!canManageEmployees(actor.role)) {
    access.OR = [{ userId: actor.id }, { userId: null, locationId: actor.locationIds.length ? { in: actor.locationIds } : "___none___" }];
  } else if (!actor.managesAllLocations) {
    access.OR = [
      { locationId: { in: actor.locationIds } },
      { user: { memberships: { some: { companyId: actor.companyId, status: "ACTIVE", ...membershipLocationWhere(actor.locationIds) } } } },
    ];
  }
  if (!canSeeRestrictedDocuments(actor.role)) access.restrictedToOwnerManager = false;
  if (filter.category) access.category = filter.category;
  if (filter.q) access.title = { contains: filter.q, mode: "insensitive" };
  if (filter.expiring) {
    const until = parseDateOnly(addIsoDays(zagrebDay(new Date()), EXPIRY_WARNING_DAYS));
    if (until) access.expiresOn = { lte: until };
  }
  return access;
}

export function documentVisibleTo(actor: DocumentAccessActor, document: DocumentAccessRecord): boolean {
  if (document.companyId !== actor.companyId) return false;
  if (document.restrictedToOwnerManager && !canSeeRestrictedDocuments(actor.role)) return false;
  if (!canManageEmployees(actor.role)) {
    if (document.userId === actor.id) return true;
    return document.userId === null && !!document.locationId && actor.locationIds.includes(document.locationId);
  }
  if (actor.managesAllLocations) return true;
  if (document.locationId && actor.locationIds.includes(document.locationId)) return true;
  return document.userId !== null;
}
