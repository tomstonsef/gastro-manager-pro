import type { UserRole } from "@prisma/client";

const RANK: Record<UserRole, number> = {
  EMPLOYEE: 1,
  MANAGER: 2,
  ADMIN: 3,
  OWNER: 4,
};

export function canManageEmployees(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canManageCompany(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN";
}

export function canSeeSalary(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN";
}

export function canAssignRole(actor: UserRole, target: UserRole): boolean {
  if (actor === "OWNER") return true;
  if (actor === "ADMIN") return target !== "OWNER";
  if (actor === "MANAGER") return target === "EMPLOYEE";
  return false;
}

export function canEditMember(actor: UserRole, target: UserRole): boolean {
  if (actor === "EMPLOYEE") return false;
  if (actor === "MANAGER") return target === "EMPLOYEE";
  if (actor === "ADMIN") return target !== "OWNER";
  return RANK[actor] >= RANK[target];
}

export function canManageWorkHours(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canEditWorkLog(
  actor: { id: string; role: UserRole },
  entry: { userId: string; status: "DRAFT" | "SUBMITTED" | "APPROVED" },
): boolean {
  if (canManageWorkHours(actor.role)) return true;
  return actor.id === entry.userId && entry.status !== "APPROVED";
}
