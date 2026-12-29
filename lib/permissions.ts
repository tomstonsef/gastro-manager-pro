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

export function canManageInventory(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canCreateGoodsReceipt(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER" || role === "EMPLOYEE";
}

export function canApproveGoodsReceipt(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canBookGoodsReceipt(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canManageFinance(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canManageWolt(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canImportWoltFinance(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN";
}

export function canManageSlinavci(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canManageCompany(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN";
}

export function canSeeSalary(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN";
}

export function canManageHaccp(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canLogHaccp(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER" || role === "EMPLOYEE";
}

export function canExportHaccp(role: UserRole): boolean {
  return canManageHaccp(role);
}

export function canManageCompliance(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canViewCompliance(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER" || role === "EMPLOYEE";
}

export function canManageLeave(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canExportAccounting(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canManageSupplierSpending(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canManageFoodCost(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canManagePhase2Ops(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canLogWaste(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER" || role === "EMPLOYEE";
}

export function canApprovePurchaseOrder(role: UserRole): boolean {
  return canApproveGoodsReceipt(role);
}

export function canImportItemSales(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN";
}

export function canManagePhase3(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function canImportEInvoice(role: UserRole): boolean {
  return canManageSupplierSpending(role);
}

export function canClockAid(role: UserRole): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER" || role === "EMPLOYEE";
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

/** Ownership check used by the hours board before the historical-day rule is applied. */
export function canDeleteTimeEntry(actor: { id: string; role: UserRole }, entry: { userId: string }): boolean {
  if (canManageEmployees(actor.role)) return true;
  return actor.id === entry.userId;
}
