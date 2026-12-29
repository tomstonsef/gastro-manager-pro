import { z } from "zod";
import { isOptionalOib, normalizeOib } from "@/lib/oib";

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
  locationId: z.string().trim().max(64).optional().default(""),
  locationIds: z.array(z.string().trim().min(1).max(64)).max(50).optional().default([]),
  role: z.enum(assignableRoles),
  contractType: z.union([z.literal(""), z.enum(contractTypes)]),
  startedOn: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/),
  endedOn: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/),
  salary: z.string().trim().max(12),
  pin: z.string().regex(/^$|^\d{4,6}$/),
  status: z.enum(membershipStates),
  oib: z.string().trim().max(11).optional().default(""),
  dateOfBirth: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/).optional().default(""),
}).superRefine((value, ctx) => {
  const ids = [...(value.locationIds ?? []), value.locationId ?? ""].map((id) => id.trim()).filter(Boolean);
  if (ids.length === 0) {
    ctx.addIssue({ code: "custom", path: ["locationIds"], message: "Odaberite barem jednu lokaciju." });
  }
  if (!isOptionalOib(normalizeOib(value.oib ?? ""))) {
    ctx.addIssue({ code: "custom", path: ["oib"], message: "OIB mora imati 11 znamenki i ispravnu kontrolnu znamenku." });
  }
});

export const STATUS_LABELS: Record<(typeof membershipStates)[number], string> = {
  ACTIVE: "Aktivan",
  SUSPENDED: "Privremeno obustavljen",
  ARCHIVED: "Arhiviran",
};

export type EmployeeInput = z.infer<typeof employeeSchema>;

export function readEmployeeForm(form: FormData) {
  const locationIds = form.getAll("locationIds").map((value) => String(value));
  const locationId = String(form.get("locationId") ?? "");
  return employeeSchema.safeParse({
    fullName: form.get("fullName") ?? "",
    email: form.get("email") ?? "",
    phone: form.get("phone") ?? "",
    jobTitle: form.get("jobTitle") ?? "",
    locationId,
    locationIds,
    role: form.get("role") ?? "",
    contractType: form.get("contractType") ?? "",
    startedOn: form.get("startedOn") ?? "",
    endedOn: form.get("endedOn") ?? "",
    salary: form.get("salary") ?? "",
    pin: form.get("pin") ?? "",
    status: form.get("status") ?? "ACTIVE",
    oib: form.get("oib") ?? "",
    dateOfBirth: form.get("dateOfBirth") ?? "",
  });
}

export function readEmployeePayload(input: unknown) {
  if (!input || typeof input !== "object") return employeeSchema.safeParse({});
  const body = input as Record<string, unknown>;
  const locationIds = Array.isArray(body.locationIds)
    ? body.locationIds.map((value) => String(value ?? ""))
    : typeof body.locationIds === "string"
      ? [body.locationIds]
      : [];
  return employeeSchema.safeParse({
    fullName: body.fullName ?? "",
    email: body.email ?? "",
    phone: body.phone ?? "",
    jobTitle: body.jobTitle ?? "",
    locationId: body.locationId ?? "",
    locationIds,
    role: body.role ?? "",
    contractType: body.contractType ?? "",
    startedOn: body.startedOn ?? "",
    endedOn: body.endedOn ?? "",
    salary: body.salary ?? "",
    pin: body.pin ?? "",
    status: body.status ?? "ACTIVE",
    oib: body.oib ?? "",
    dateOfBirth: body.dateOfBirth ?? "",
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
