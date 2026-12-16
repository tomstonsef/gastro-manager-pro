import type { UserRole } from "@prisma/client";

const RANK: Record<UserRole, number> = {
  EMPLOYEE: 1,
  MANAGER: 2,
  ADMIN: 3,
  OWNER: 4,
};

export const ROLE_LABELS: Record<UserRole, string> = {
  OWNER: "Vlasnik",
  ADMIN: "Administrator",
  MANAGER: "Voditelj",
  EMPLOYEE: "Zaposlenik",
};

export function highestRole(roles: UserRole[]): UserRole {
  if (roles.length === 0) return "EMPLOYEE";
  return roles.reduce((best, role) => (RANK[role] > RANK[best] ? role : best));
}

export function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "•";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toLocaleUpperCase("hr-HR");
}
