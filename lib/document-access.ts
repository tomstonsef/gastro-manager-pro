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
  category?: string | null;
};

const BUSINESS_DOCUMENT_CATEGORIES = new Set([
  "UGOVOR_NAJAM",
  "UGOVOR_DOBAVLJAC",
  "RACUN_DOBAVLJAC",
  "REZIJE",
  "ATEST_DOZVOLA",
  "EVIDENCIJA_RADA",
  "HACCP",
  "ATEST",
  "DECISION",
  "PERMIT",
  "INSPECTION",
  "SUPPLIER_CONTRACT",
]);

/**
 * Company and location files stay with OWNER/MANAGER unless someone deliberately opens them.
 * Employee-linked personal papers remain visible to that worker by default.
 */
export function defaultRestrictedToOwnerManager(input: { category: string; userId?: string | null }): boolean {
  if (input.category === "EVIDENCIJA_RADA") return true;
  if (BUSINESS_DOCUMENT_CATEGORIES.has(input.category)) return true;
  return !input.userId;
}

export function canSeeWorkTimeEvidence(role: UserRole): boolean {
  return canSeeRestrictedDocuments(role);
}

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
  if (!canSeeWorkTimeEvidence(actor.role)) {
    if (filter.category === "EVIDENCIJA_RADA") access.id = "___none___";
    else if (filter.category) access.category = filter.category;
    else access.category = { not: "EVIDENCIJA_RADA" };
  } else if (filter.category) {
    access.category = filter.category;
  }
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
  if (document.category === "EVIDENCIJA_RADA" && !canSeeWorkTimeEvidence(actor.role)) return false;
  if (!canManageEmployees(actor.role)) {
    if (document.userId === actor.id) return true;
    return document.userId === null && !!document.locationId && actor.locationIds.includes(document.locationId);
  }
  if (actor.managesAllLocations) return true;
  if (document.locationId && actor.locationIds.includes(document.locationId)) return true;
  return document.userId !== null;
}

/** Documents linked to one employee, still filtered by archive access and restricted visibility. */
export function employeeDocumentWhere(actor: DocumentAccessActor, employeeId: string): Prisma.DocumentWhereInput {
  return { ...documentWhere(actor, {}), userId: employeeId };
}

export const EMPLOYEE_SANITARY_CATEGORIES = ["SANITARNA", "SANITARY"] as const;

export type EmployeeDocumentGroup = "sanitary" | "evidencija" | "other";

export function employeeDocumentGroup(category: string): EmployeeDocumentGroup {
  if (category === "SANITARNA" || category === "SANITARY") return "sanitary";
  if (category === "EVIDENCIJA_RADA") return "evidencija";
  return "other";
}

export function splitEmployeeDocuments<T extends { category: string }>(documents: T[]): {
  sanitary: T[];
  evidencija: T[];
  other: T[];
} {
  const sanitary: T[] = [];
  const evidencija: T[] = [];
  const other: T[] = [];
  for (const document of documents) {
    const group = employeeDocumentGroup(document.category);
    if (group === "sanitary") sanitary.push(document);
    else if (group === "evidencija") evidencija.push(document);
    else other.push(document);
  }
  return { sanitary, evidencija, other };
}

const SAFE_RETURN_ID = /^[A-Za-z0-9_-]+$/;

/**
 * Allow only same-origin employee or document paths.
 * Rejects protocol-relative URLs, traversal, and unrelated app routes.
 */
export function safeDocumentReturnTo(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value) return null;
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return null;
  }
  if (decoded.includes("\\") || decoded.includes("://") || decoded.includes("..") || decoded.includes("//") || decoded.includes(":") || decoded.includes("?") || decoded.includes("#")) {
    return null;
  }
  if (!decoded.startsWith("/employees/") && !decoded.startsWith("/documents")) return null;
  const path = decoded.endsWith("/") && decoded !== "/" ? decoded.slice(0, -1) : decoded;
  if (path === "/documents") return "/documents";
  if (path.startsWith("/employees/")) {
    const id = path.slice("/employees/".length);
    return SAFE_RETURN_ID.test(id) ? `/employees/${id}` : null;
  }
  if (path.startsWith("/documents/")) {
    const id = path.slice("/documents/".length);
    return SAFE_RETURN_ID.test(id) ? `/documents/${id}` : null;
  }
  return null;
}
