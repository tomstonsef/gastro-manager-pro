import "server-only";
import type { Prisma } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import {
  addMonthsIso,
  complianceNeedsAttention,
  complianceStatus,
  isComplianceCategory,
  parseValidityMonths,
  type ComplianceCategoryName,
} from "@/lib/compliance-rules";
import { parseDateOnly } from "@/lib/employee-input";
import { daysUntilExpiry } from "@/lib/ops-rules";
import { canManageCompliance, canViewCompliance } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export class ComplianceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ComplianceError";
  }
}

function locationGuard(actor: CurrentUser, locationId: string) {
  if (!actor.managesAllLocations && !actor.locationIds.includes(locationId)) {
    throw new ComplianceError("Lokacija nije u vašem opsegu.");
  }
}

function locationScope(actor: CurrentUser, locationId?: string): Prisma.ComplianceRecordWhereInput {
  if (locationId) {
    locationGuard(actor, locationId);
    return { locationId };
  }
  if (actor.managesAllLocations) return {};
  return { locationId: { in: actor.locationIds.length ? actor.locationIds : ["___none___"] } };
}

async function companyLocation(actor: CurrentUser, locationId: string) {
  const location = await prisma.location.findFirst({
    where: { id: locationId, companyId: actor.companyId, isActive: true },
    select: { id: true, name: true, address: true },
  });
  if (!location) throw new ComplianceError("Lokacija nije dostupna.");
  locationGuard(actor, location.id);
  return location;
}

function assertViewer(actor: CurrentUser) {
  if (!canViewCompliance(actor.role)) throw new ComplianceError("Nemate ovlast za rokove i ateste.");
}

function assertManager(actor: CurrentUser) {
  if (!canManageCompliance(actor.role)) throw new ComplianceError("Nemate ovlast za upravljanje rokovima i atestima.");
}

function cleanOptional(value: string | undefined, max: number): string | null {
  const text = (value ?? "").trim();
  if (!text) return null;
  return text.slice(0, max);
}

export async function complianceLocations(actor: CurrentUser) {
  return prisma.location.findMany({
    where: {
      companyId: actor.companyId,
      isActive: true,
      ...(actor.managesAllLocations ? {} : { id: { in: actor.locationIds } }),
    },
    select: { id: true, name: true, address: true },
    orderBy: { name: "asc" },
  });
}

export async function listCompliance(actor: CurrentUser, locationId?: string) {
  assertViewer(actor);
  const rows = await prisma.complianceRecord.findMany({
    where: { companyId: actor.companyId, ...locationScope(actor, locationId) },
    include: {
      location: { select: { id: true, name: true } },
      createdBy: { select: { fullName: true } },
    },
    orderBy: [{ expiresAt: "asc" }, { title: "asc" }],
  });
  const now = new Date();
  return rows.map((row) => ({
    ...row,
    status: complianceStatus(row.expiresAt, now),
    daysRemaining: daysUntilExpiry(row.expiresAt, now),
  }));
}

export async function getCompliance(actor: CurrentUser, id: string) {
  assertViewer(actor);
  const row = await prisma.complianceRecord.findFirst({
    where: { id, companyId: actor.companyId },
    include: { location: { select: { id: true, name: true } } },
  });
  if (!row) return null;
  locationGuard(actor, row.locationId);
  return row;
}

function parseRecordInput(input: {
  locationId: string;
  title: string;
  category: string;
  providerName?: string;
  providerPhone?: string;
  providerEmail?: string;
  lastInspectionDate: string;
  validityMonths: unknown;
  notes?: string;
  remindAt30?: boolean;
  remindAt14?: boolean;
  remindAt7?: boolean;
}) {
  const title = input.title.trim();
  if (title.length < 2 || title.length > 140) throw new ComplianceError("Naziv atesta mora imati 2 do 140 znakova.");
  if (!isComplianceCategory(input.category)) throw new ComplianceError("Kategorija nije ispravna.");
  const lastInspectionDate = parseDateOnly(input.lastInspectionDate);
  if (!lastInspectionDate) throw new ComplianceError("Datum pregleda nije ispravan.");
  const validityMonths = parseValidityMonths(input.validityMonths);
  if (!validityMonths) throw new ComplianceError("Rok valjanosti mora biti 1 do 120 mjeseci.");
  const expiresIso = addMonthsIso(input.lastInspectionDate, validityMonths);
  const expiresAt = parseDateOnly(expiresIso);
  if (!expiresAt) throw new ComplianceError("Datum isteka nije ispravan.");
  return {
    title,
    category: input.category as ComplianceCategoryName,
    providerName: cleanOptional(input.providerName, 120),
    providerPhone: cleanOptional(input.providerPhone, 40),
    providerEmail: cleanOptional(input.providerEmail, 120),
    lastInspectionDate,
    validityMonths,
    expiresAt,
    notes: cleanOptional(input.notes, 2000),
    remindAt30: input.remindAt30 !== false,
    remindAt14: input.remindAt14 !== false,
    remindAt7: input.remindAt7 !== false,
  };
}

export async function saveCompliance(
  actor: CurrentUser,
  input: {
    id?: string;
    locationId: string;
    title: string;
    category: string;
    providerName?: string;
    providerPhone?: string;
    providerEmail?: string;
    lastInspectionDate: string;
    validityMonths: unknown;
    notes?: string;
    remindAt30?: boolean;
    remindAt14?: boolean;
    remindAt7?: boolean;
    fileName?: string | null;
    storagePath?: string | null;
    mimeType?: string | null;
    sizeBytes?: number | null;
  },
) {
  assertManager(actor);
  await companyLocation(actor, input.locationId);
  const data = parseRecordInput(input);
  if (input.id) {
    const existing = await prisma.complianceRecord.findFirst({ where: { id: input.id, companyId: actor.companyId } });
    if (!existing) throw new ComplianceError("Zapis nije pronađen.");
    locationGuard(actor, existing.locationId);
    const updated = await prisma.complianceRecord.update({
      where: { id: existing.id },
      data: {
        locationId: input.locationId,
        ...data,
        ...(input.storagePath
          ? {
              fileName: input.fileName ?? existing.fileName,
              storagePath: input.storagePath,
              mimeType: input.mimeType ?? existing.mimeType,
              sizeBytes: input.sizeBytes ?? existing.sizeBytes,
            }
          : {}),
      },
    });
    await writeAudit(actor, "COMPLIANCE_UPDATE", "ComplianceRecord", updated.id, `Atest „${data.title}” je ažuriran.`);
    return updated;
  }
  const created = await prisma.complianceRecord.create({
    data: {
      companyId: actor.companyId,
      locationId: input.locationId,
      createdById: actor.id,
      ...data,
      fileName: input.fileName ?? null,
      storagePath: input.storagePath ?? null,
      mimeType: input.mimeType ?? null,
      sizeBytes: input.sizeBytes ?? null,
    },
  });
  await writeAudit(actor, "COMPLIANCE_CREATE", "ComplianceRecord", created.id, `Atest „${data.title}” je dodan.`);
  return created;
}

export async function renewCompliance(
  actor: CurrentUser,
  input: {
    id: string;
    lastInspectionDate: string;
    validityMonths: unknown;
    notes?: string;
    fileName?: string | null;
    storagePath?: string | null;
    mimeType?: string | null;
    sizeBytes?: number | null;
  },
) {
  assertManager(actor);
  const existing = await prisma.complianceRecord.findFirst({ where: { id: input.id, companyId: actor.companyId } });
  if (!existing) throw new ComplianceError("Zapis nije pronađen.");
  locationGuard(actor, existing.locationId);
  const lastInspectionDate = parseDateOnly(input.lastInspectionDate);
  if (!lastInspectionDate) throw new ComplianceError("Datum pregleda nije ispravan.");
  const validityMonths = parseValidityMonths(input.validityMonths) ?? existing.validityMonths;
  const expiresAt = parseDateOnly(addMonthsIso(input.lastInspectionDate, validityMonths));
  if (!expiresAt) throw new ComplianceError("Datum isteka nije ispravan.");
  const updated = await prisma.complianceRecord.update({
    where: { id: existing.id },
    data: {
      lastInspectionDate,
      validityMonths,
      expiresAt,
      notes: input.notes !== undefined ? cleanOptional(input.notes, 2000) : existing.notes,
      ...(input.storagePath
        ? {
            fileName: input.fileName ?? existing.fileName,
            storagePath: input.storagePath,
            mimeType: input.mimeType ?? existing.mimeType,
            sizeBytes: input.sizeBytes ?? existing.sizeBytes,
          }
        : {}),
    },
  });
  await writeAudit(
    actor,
    "COMPLIANCE_RENEW",
    "ComplianceRecord",
    updated.id,
    `Atest „${existing.title}” je obnovljen do ${updated.expiresAt.toISOString().slice(0, 10)}.`,
  );
  return { updated, previousPath: existing.storagePath };
}

export async function deleteCompliance(actor: CurrentUser, id: string) {
  assertManager(actor);
  const existing = await prisma.complianceRecord.findFirst({ where: { id, companyId: actor.companyId } });
  if (!existing) throw new ComplianceError("Zapis nije pronađen.");
  locationGuard(actor, existing.locationId);
  await prisma.complianceRecord.delete({ where: { id: existing.id } });
  await writeAudit(actor, "COMPLIANCE_DELETE", "ComplianceRecord", existing.id, `Atest „${existing.title}” je obrisan.`);
  return existing;
}

export async function complianceDashboardAlerts(actor: CurrentUser) {
  if (!canViewCompliance(actor.role)) return [];
  const rows = await listCompliance(actor);
  return rows.filter((row) => complianceNeedsAttention(row.status)).slice(0, 12);
}

export async function sanitaryStaffSummary(actor: CurrentUser) {
  if (!canManageCompliance(actor.role) && actor.role !== "EMPLOYEE") return { total: 0, expiring: 0 };
  const documents = await prisma.document.findMany({
    where: {
      companyId: actor.companyId,
      category: { in: ["SANITARNA", "SANITARY"] },
      userId: { not: null },
      ...(actor.managesAllLocations ? {} : { OR: [{ locationId: null }, { locationId: { in: actor.locationIds } }] }),
    },
    select: { expiresOn: true },
  });
  const now = new Date();
  const expiring = documents.filter((document) => {
    const days = daysUntilExpiry(document.expiresOn, now);
    return days !== null && days <= 30;
  }).length;
  return { total: documents.length, expiring };
}
