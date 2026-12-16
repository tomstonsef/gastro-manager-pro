import { z } from "zod";

export const contractTypes = ["INDEFINITE", "FIXED_TERM", "STUDENT", "OCCASIONAL", "OTHER"] as const;
export const assignableRoles = ["OWNER", "ADMIN", "MANAGER", "EMPLOYEE"] as const;
export const membershipStates = ["ACTIVE", "SUSPENDED", "ARCHIVED"] as const;

export const CONTRACT_LABELS: Record<(typeof contractTypes)[number], string> = {
  INDEFINITE: "Na neodređeno",
  FIXED_TERM: "Na određeno",
  STUDENT: "Studentski",
  OCCASIONAL: "Honorarno",
  OTHER: "Ostalo",
};

export const employeeSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.union([z.literal(""), z.string().trim().email().max(200)]),
  phone: z.string().trim().max(30),
  jobTitle: z.string().trim().max(80),
  locationId: z.string().trim().min(1).max(64),
  role: z.enum(assignableRoles),
  contractType: z.union([z.literal(""), z.enum(contractTypes)]),
  startedOn: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/),
  endedOn: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/),
  salary: z.string().trim().max(12),
  pin: z.string().regex(/^$|^\d{4,6}$/),
  status: z.enum(membershipStates),
});

export const STATUS_LABELS: Record<(typeof membershipStates)[number], string> = {
  ACTIVE: "Aktivan",
  SUSPENDED: "Privremeno obustavljen",
  ARCHIVED: "Arhiviran",
};

export type EmployeeInput = z.infer<typeof employeeSchema>;

export function readEmployeeForm(form: FormData) {
  return employeeSchema.safeParse({
    fullName: form.get("fullName") ?? "",
    email: form.get("email") ?? "",
    phone: form.get("phone") ?? "",
    jobTitle: form.get("jobTitle") ?? "",
    locationId: form.get("locationId") ?? "",
    role: form.get("role") ?? "",
    contractType: form.get("contractType") ?? "",
    startedOn: form.get("startedOn") ?? "",
    endedOn: form.get("endedOn") ?? "",
    salary: form.get("salary") ?? "",
    pin: form.get("pin") ?? "",
    status: form.get("status") ?? "ACTIVE",
  });
}

export function parseDateOnly(value: string): Date | null {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatDateOnly(value: Date | null): string {
  if (!value) return "";
  return value.toISOString().slice(0, 10);
}
