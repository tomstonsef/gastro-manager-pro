import "server-only";
import { writeAudit } from "@/lib/audit";
import type { CurrentUser } from "@/lib/auth";
import {
  accountingZipFileName,
  buildLimaniReadme,
  defaultAccountingSections,
  sanitizeZipPath,
  selectedSectionList,
  type AccountingSectionFlags,
} from "@/lib/accounting-export-rules";
import { buildZipArchive, type ZipArchiveEntry } from "@/lib/evidencija-zip";
import { loadAttendance } from "@/lib/hours";
import { attendanceCodeForLeave, monthRangeIso } from "@/lib/leave-rules";
import { membershipLocationWhere } from "@/lib/membership-locations";
import { attendanceEmployeesForNn55, buildNn55Sheet, monthDateBounds, nn55FileName, nn55Workbook } from "@/lib/nn55-export";
import { canManageEmployees } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { downloadDocumentBytes, storageConfigured } from "@/lib/storage";
import { buildXlsx } from "@/lib/xlsx";
import { zagrebDay } from "@/lib/ops-rules";

export class AccountingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AccountingError";
  }
}

export type AccountingPreview = {
  year: number;
  month: number;
  locationId: string | null;
  locationName: string;
  attendanceEmployees: number;
  pendingLeave: number;
  approvedLeave: number;
  slinavci: number;
  documents: number;
  receipts: number;
};

function assertExporter(actor: CurrentUser) {
  if (!canManageEmployees(actor.role)) throw new AccountingError("Nemate ovlast za paket za knjigovodstvo.");
}

function locationFilter(actor: CurrentUser, locationId?: string) {
  if (locationId) {
    if (!actor.managesAllLocations && !actor.locationIds.includes(locationId)) {
      throw new AccountingError("Lokacija nije u vašem opsegu.");
    }
    return locationId;
  }
  return undefined;
}

async function scopedEmployees(actor: CurrentUser, locationId?: string) {
  const memberships = await prisma.membership.findMany({
    where: {
      companyId: actor.companyId,
      status: "ACTIVE",
      ...(locationId
        ? membershipLocationWhere([locationId])
        : actor.managesAllLocations
          ? {}
          : membershipLocationWhere(actor.locationIds)),
    },
    select: {
      role: true,
      location: { select: { name: true } },
      user: { select: { id: true, fullName: true, jobTitle: true } },
    },
  });
  const byId = new Map<string, { id: string; fullName: string; jobTitle: string | null; role: string; locationName: string }>();
  for (const membership of memberships) {
    if (byId.has(membership.user.id) && membership.role === "OWNER") continue;
    byId.set(membership.user.id, {
      id: membership.user.id,
      fullName: membership.user.fullName,
      jobTitle: membership.user.jobTitle,
      role: membership.role,
      locationName: membership.location?.name ?? "Sve lokacije",
    });
  }
  return attendanceEmployeesForNn55([...byId.values()]).sort((a, b) => a.fullName.localeCompare(b.fullName, "hr"));
}

export async function previewAccountingExport(
  actor: CurrentUser,
  input: { year: number; month: number; locationId?: string },
): Promise<AccountingPreview> {
  assertExporter(actor);
  const locationId = locationFilter(actor, input.locationId);
  const range = monthRangeIso(input.year, input.month);
  const employees = await scopedEmployees(actor, locationId);
  const location = locationId
    ? await prisma.location.findFirst({ where: { id: locationId, companyId: actor.companyId }, select: { name: true } })
    : null;
  const leaveWhere = {
    companyId: actor.companyId,
    startDate: { lte: new Date(`${range.to}T00:00:00.000Z`) },
    endDate: { gte: new Date(`${range.from}T00:00:00.000Z`) },
    ...(locationId ? { locationId } : actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds } }),
  };
  const [pendingLeave, approvedLeave, slinavci, documents, receipts] = await Promise.all([
    prisma.leaveRequest.count({ where: { ...leaveWhere, status: "PENDING" } }),
    prisma.leaveRequest.count({ where: { ...leaveWhere, status: "APPROVED" } }),
    prisma.retailReceipt.count({
      where: {
        companyId: actor.companyId,
        createdAt: { gte: new Date(`${range.from}T00:00:00.000Z`), lt: new Date(`${monthDateBounds(input.year, input.month).next}T00:00:00.000Z`) },
        ...(locationId ? { locationId } : actor.managesAllLocations ? {} : { OR: [{ locationId: null }, { locationId: { in: actor.locationIds } }] }),
      },
    }),
    prisma.document.count({
      where: {
        companyId: actor.companyId,
        createdAt: { gte: new Date(`${range.from}T00:00:00.000Z`), lt: new Date(`${monthDateBounds(input.year, input.month).next}T00:00:00.000Z`) },
        ...(locationId ? { locationId } : {}),
      },
    }),
    prisma.goodsReceipt.count({
      where: {
        companyId: actor.companyId,
        receiptDate: { gte: new Date(`${range.from}T00:00:00.000Z`), lte: new Date(`${range.to}T00:00:00.000Z`) },
        ...(locationId ? { locationId } : actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds } }),
      },
    }),
  ]);
  return {
    year: input.year,
    month: input.month,
    locationId: locationId ?? null,
    locationName: location?.name ?? "Sve lokacije",
    attendanceEmployees: employees.length,
    pendingLeave,
    approvedLeave,
    slinavci,
    documents,
    receipts,
  };
}

export async function buildAccountingZip(
  actor: CurrentUser,
  input: { year: number; month: number; locationId?: string; sections?: AccountingSectionFlags },
) {
  assertExporter(actor);
  const sections = input.sections ?? defaultAccountingSections();
  if (selectedSectionList(sections).length === 0) throw new AccountingError("Odaberite barem jednu cjelinu paketa.");
  const locationId = locationFilter(actor, input.locationId);
  const range = monthRangeIso(input.year, input.month);
  const bounds = monthDateBounds(input.year, input.month);
  const preview = await previewAccountingExport(actor, input);
  const employees = await scopedEmployees(actor, locationId);
  const attendance = await loadAttendance(actor, range.from, range.to, locationId);
  const entries: ZipArchiveEntry[] = [];
  const notes: string[] = [];
  const files: string[] = [];

  if (sections.attendance) {
    for (const employee of employees) {
      const logs = attendance.logs.filter((log) => log.userId === employee.id);
      const marks = attendance.marks
        .filter((mark) => mark.userId === employee.id)
        .map((mark) => ({ date: mark.date, code: mark.code === "SD" ? "SL" as const : mark.code === "NP" ? "NP" as const : mark.code }));
      const sheet = buildNn55Sheet({
        companyName: actor.companyName,
        locationName: employee.locationName,
        employeeName: employee.fullName,
        jobTitle: employee.jobTitle,
        year: input.year,
        month: input.month,
        logs,
        marks,
      });
      const name = sanitizeZipPath("01_Evidencija_radnog_vremena", nn55FileName(employee.fullName, input.year, input.month));
      entries.push({ name, data: nn55Workbook(sheet) });
      files.push(name);
    }
  }

  if (sections.summary) {
    const rows: Array<Array<string | number>> = [[
      "Zaposlenik",
      "Redovni sati",
      "Prekovremeni",
      "Noćni",
      "Nedjelja/blagdan",
      "GO dani",
      "BO dani",
      "SL dani",
      "NP dani",
      "Ukupno sati",
      "Napomena",
    ]];
    for (const employee of employees) {
      const logs = attendance.logs.filter((log) => log.userId === employee.id);
      const sheet = buildNn55Sheet({
        companyName: actor.companyName,
        locationName: employee.locationName,
        employeeName: employee.fullName,
        jobTitle: employee.jobTitle,
        year: input.year,
        month: input.month,
        logs,
        marks: attendance.marks.filter((mark) => mark.userId === employee.id).map((mark) => ({
          date: mark.date,
          code: mark.code === "SD" ? "SL" : mark.code,
        })),
      });
      const regular = sheet.days.reduce((sum, day) => sum + day.regularHours, 0);
      const overtime = sheet.days.reduce((sum, day) => sum + day.overtimeHours, 0);
      const night = sheet.days.reduce((sum, day) => sum + day.nightHours, 0);
      const sunday = sheet.days.reduce((sum, day) => sum + day.sundayHolidayHours, 0);
      rows.push([
        employee.fullName,
        round2(regular),
        round2(overtime),
        round2(night),
        round2(sunday),
        sheet.days.filter((day) => day.mark === "GO").length,
        sheet.days.filter((day) => day.mark === "BO").length,
        sheet.days.filter((day) => day.mark === "SL").length,
        sheet.days.filter((day) => day.mark === "NP").length,
        round2(regular + overtime),
        "",
      ]);
    }
    const name = `02_Sazetak_sati_i_odsustava_${input.year}-${String(input.month).padStart(2, "0")}.xlsx`;
    entries.push({ name, data: buildXlsx([{ name: "Sazetak", rows }]) });
    files.push(name);
  }

  if (sections.leave) {
    const requests = await prisma.leaveRequest.findMany({
      where: {
        companyId: actor.companyId,
        status: "APPROVED",
        startDate: { lte: new Date(`${range.to}T00:00:00.000Z`) },
        endDate: { gte: new Date(`${range.from}T00:00:00.000Z`) },
        ...(locationId ? { locationId } : actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds } }),
      },
      select: {
        id: true,
        type: true,
        startDate: true,
        endDate: true,
        workingDays: true,
        calendarDays: true,
        note: true,
        fileName: true,
        storagePath: true,
        user: { select: { fullName: true } },
        location: { select: { name: true } },
      },
      orderBy: [{ startDate: "asc" }, { user: { fullName: "asc" } }],
    });
    const rows: Array<Array<string | number>> = [[
      "Zaposlenik", "Lokacija", "Vrsta", "Od", "Do", "Radni dani", "Kalendarski dani", "Napomena", "Prilog",
    ]];
    for (const request of requests) {
      rows.push([
        request.user.fullName,
        request.location.name,
        attendanceCodeForLeave(request.type),
        request.startDate.toISOString().slice(0, 10),
        request.endDate.toISOString().slice(0, 10),
        request.workingDays,
        request.calendarDays,
        request.note ?? "",
        request.fileName ?? "",
      ]);
      if (!request.storagePath || !request.fileName) continue;
      if (!storageConfigured()) {
        notes.push(`Preskočen prilog ${request.fileName}: arhiva datoteka nije povezana.`);
        continue;
      }
      try {
        const bytes = await downloadDocumentBytes(request.storagePath);
        const name = sanitizeZipPath("03_Odobreni_zahtjevi_i_doznake", `${request.user.fullName}_${request.fileName}`);
        entries.push({ name, data: bytes });
        files.push(name);
      } catch {
        notes.push(`Preskočen nedostajući prilog ${request.fileName} za ${request.user.fullName}.`);
      }
    }
    const summaryName = "03_Odobreni_zahtjevi_i_doznake/Odobreni_zahtjevi.xlsx";
    entries.push({ name: summaryName, data: buildXlsx([{ name: "Zahtjevi", rows }]) });
    files.push(summaryName);
  }

  if (sections.documents) {
    const createdFrom = new Date(`${range.from}T00:00:00.000Z`);
    const createdTo = new Date(`${bounds.next}T00:00:00.000Z`);
    const [receipts, slinavci, documents] = await Promise.all([
      prisma.goodsReceipt.findMany({
        where: {
          companyId: actor.companyId,
          receiptDate: { gte: new Date(`${range.from}T00:00:00.000Z`), lte: new Date(`${range.to}T00:00:00.000Z`) },
          ...(locationId ? { locationId } : actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds } }),
        },
        select: {
          receiptNumber: true,
          receiptDate: true,
          supplierName: true,
          invoiceNumber: true,
          status: true,
          totalGross: true,
          location: { select: { name: true } },
          document: { select: { fileName: true, storagePath: true } },
        },
        orderBy: { receiptDate: "asc" },
      }),
      prisma.retailReceipt.findMany({
        where: {
          companyId: actor.companyId,
          createdAt: { gte: createdFrom, lt: createdTo },
          ...(locationId ? { locationId } : actor.managesAllLocations ? {} : { OR: [{ locationId: null }, { locationId: { in: actor.locationIds } }] }),
        },
        select: {
          fileName: true,
          storageKey: true,
          supplierName: true,
          invoiceNumber: true,
          receiptDate: true,
          grossAmount: true,
          status: true,
          location: { select: { name: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.document.findMany({
        where: {
          companyId: actor.companyId,
          createdAt: { gte: createdFrom, lt: createdTo },
          category: { in: ["RACUN_DOBAVLJAC", "REZIJE", "UGOVOR_DOBAVLJAC", "OSTALO"] },
          ...(locationId ? { locationId } : {}),
        },
        select: { title: true, fileName: true, storagePath: true, category: true, documentNumber: true, issueDate: true },
        orderBy: { createdAt: "asc" },
      }),
    ]);
    const rows: Array<Array<string | number>> = [["Vrsta", "Broj", "Datum", "Dobavljač", "Lokacija", "Iznos", "Status", "Datoteka"]];
    for (const receipt of receipts) {
      rows.push([
        "Primka",
        receipt.receiptNumber,
        receipt.receiptDate.toISOString().slice(0, 10),
        receipt.supplierName ?? "",
        receipt.location.name,
        Number(receipt.totalGross),
        receipt.status,
        receipt.document?.fileName ?? "",
      ]);
      await maybeAttach(entries, files, notes, "04_Poslovni_dokumenti_i_racuni", receipt.document?.fileName, receipt.document?.storagePath);
    }
    for (const slinavac of slinavci) {
      rows.push([
        "Račun (izvan e-Računa)",
        slinavac.invoiceNumber ?? "",
        slinavac.receiptDate ? slinavac.receiptDate.toISOString().slice(0, 10) : "",
        slinavac.supplierName ?? "",
        slinavac.location?.name ?? "",
        slinavac.grossAmount ? Number(slinavac.grossAmount) : "",
        slinavac.status,
        slinavac.fileName,
      ]);
      await maybeAttach(entries, files, notes, "04_Poslovni_dokumenti_i_racuni", slinavac.fileName, slinavac.storageKey);
    }
    for (const document of documents) {
      rows.push([
        document.category,
        document.documentNumber ?? "",
        document.issueDate ? document.issueDate.toISOString().slice(0, 10) : "",
        document.title,
        "",
        "",
        "",
        document.fileName ?? "",
      ]);
      await maybeAttach(entries, files, notes, "04_Poslovni_dokumenti_i_racuni", document.fileName, document.storagePath);
    }
    const summaryName = "04_Poslovni_dokumenti_i_racuni/Poslovni_dokumenti.xlsx";
    entries.push({ name: summaryName, data: buildXlsx([{ name: "Dokumenti", rows }]) });
    files.push(summaryName);
  }

  const readme = buildLimaniReadme({
    companyName: actor.companyName,
    period: `${range.from} – ${range.to}`,
    locationName: preview.locationName,
    generatedAt: new Date().toISOString(),
    employeeCount: employees.length,
    files: ["README_LIMANI.txt", ...files],
    notes,
  });
  entries.unshift({ name: "README_LIMANI.txt", data: Buffer.from(readme, "utf8") });
  if (notes.length > 0) {
    entries.push({ name: "MANIFEST.txt", data: Buffer.from(`${notes.join("\n")}\n`, "utf8") });
  }

  const zip = buildZipArchive(entries);
  const fileName = accountingZipFileName(actor.companyName, input.year, input.month);
  await writeAudit(
    actor,
    "ACCOUNTING_EXPORT",
    "AccountingZip",
    `${input.year}-${String(input.month).padStart(2, "0")}`,
    `Izvezen paket za knjigovodstvo ${fileName}; lokacija ${preview.locationName}; cjeline ${selectedSectionList(sections).join(",")}.`,
  );
  return { zip, fileName, preview };
}

async function maybeAttach(
  entries: ZipArchiveEntry[],
  files: string[],
  notes: string[],
  folder: string,
  fileName?: string | null,
  storagePath?: string | null,
) {
  if (!fileName || !storagePath) return;
  if (!storageConfigured()) {
    notes.push(`Preskočen prilog ${fileName}: arhiva datoteka nije povezana.`);
    return;
  }
  try {
    const bytes = await downloadDocumentBytes(storagePath);
    const name = sanitizeZipPath(folder, fileName);
    entries.push({ name, data: bytes });
    files.push(name);
  } catch {
    notes.push(`Preskočen nedostajući prilog ${fileName}.`);
  }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function defaultAccountingPeriod(today = zagrebDay(new Date())) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  if (month === 1) return { year: year - 1, month: 12 };
  return { year, month: month - 1 };
}
