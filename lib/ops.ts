import "server-only";
import type { DocumentCategory, Prisma, ShiftKind, TaskStatus, TimeEntryKind } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { canMutateTimeEntry, HISTORICAL_HOURS_MESSAGE } from "@/lib/hours-access";
import { canDeleteTimeEntry, canManageEmployees, canSeeSalary } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { parseDateOnly } from "@/lib/employee-input";
import {
  actorMembershipScope,
  assignedLocationIds,
  assignedLocations,
  membershipAtLocationWhere,
  membershipLocationWhere,
  overlapsLocations,
} from "@/lib/membership-locations";
import { defaultRestrictedToOwnerManager, documentWhere, employeeDocumentWhere } from "@/lib/document-access";
import { addIsoDays, DOCUMENT_LABELS, EXPIRY_WARNING_DAYS, daysUntilExpiry, minutesBetween, zagrebDay } from "@/lib/ops-rules";

export class OpsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OpsError";
  }
}

export function manages(actor: CurrentUser) {
  return canManageEmployees(actor.role);
}

function locationGuard(actor: CurrentUser, locationId: string) {
  if (!actor.managesAllLocations && !actor.locationIds.includes(locationId)) {
    throw new OpsError("Lokacija nije u vašem opsegu.");
  }
}

async function companyLocation(actor: CurrentUser, locationId: string) {
  const location = await prisma.location.findFirst({
    where: { id: locationId, companyId: actor.companyId, isActive: true },
    select: { id: true, name: true },
  });
  if (!location) throw new OpsError("Lokacija nije dostupna.");
  locationGuard(actor, location.id);
  return location;
}

async function companyEmployee(actor: CurrentUser, userId: string, locationId: string) {
  const membership = await prisma.membership.findFirst({
    where: {
      userId,
      companyId: actor.companyId,
      status: "ACTIVE",
      ...membershipAtLocationWhere(locationId),
    },
    select: { userId: true },
  });
  if (!membership) throw new OpsError("Zaposlenik nije aktivan na toj lokaciji.");
}

export async function peopleForLocation(actor: CurrentUser, locationId?: string) {
  return prisma.user.findMany({
    where: {
      memberships: {
        some: {
          companyId: actor.companyId,
          status: "ACTIVE",
          ...(locationId
            ? membershipAtLocationWhere(locationId)
            : actor.managesAllLocations
              ? {}
              : membershipLocationWhere(actor.locationIds)),
        },
      },
    },
    select: { id: true, fullName: true },
    orderBy: { fullName: "asc" },
  });
}

export async function locationsFor(actor: CurrentUser) {
  return prisma.location.findMany({
    where: {
      companyId: actor.companyId,
      isActive: true,
      ...(actor.managesAllLocations ? {} : { id: { in: actor.locationIds } }),
    },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

export async function listShifts(actor: CurrentUser, from: Date, to: Date) {
  const ownOnly = !manages(actor);
  return prisma.shift.findMany({
    where: {
      companyId: actor.companyId,
      startsAt: { gte: from, lt: to },
      ...(ownOnly ? { userId: actor.id } : actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds } }),
    },
    select: {
      id: true,
      startsAt: true,
      endsAt: true,
      kind: true,
      notes: true,
      location: { select: { id: true, name: true } },
      user: { select: { id: true, fullName: true } },
      swaps: { where: { status: "PENDING" }, select: { id: true, target: { select: { fullName: true } } } },
    },
    orderBy: { startsAt: "asc" },
  });
}

export async function createShift(actor: CurrentUser, input: { locationId: string; userId: string; startsAt: Date; endsAt: Date; kind: ShiftKind; notes: string }) {
  if (!manages(actor)) throw new OpsError("Nemate ovlast za raspored.");
  if (input.endsAt <= input.startsAt) throw new OpsError("Smjena mora završiti nakon početka.");
  await companyLocation(actor, input.locationId);
  await companyEmployee(actor, input.userId, input.locationId);
  const shift = await prisma.shift.create({
    data: {
      companyId: actor.companyId,
      locationId: input.locationId,
      userId: input.userId,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      kind: input.kind,
      notes: input.notes || null,
      createdById: actor.id,
    },
  });
  await audit(actor, "SHIFT_CREATE", "Shift", shift.id, "Smjena je dodana u raspored.");
  return shift.id;
}

export async function deleteShift(actor: CurrentUser, shiftId: string) {
  if (!manages(actor)) throw new OpsError("Nemate ovlast za raspored.");
  const shift = await prisma.shift.findFirst({ where: { id: shiftId, companyId: actor.companyId } });
  if (!shift) throw new OpsError("Smjena nije pronađena.");
  locationGuard(actor, shift.locationId);
  await prisma.shift.delete({ where: { id: shift.id } });
  await audit(actor, "SHIFT_DELETE", "Shift", shift.id, "Smjena je uklonjena iz rasporeda.");
}

export async function requestSwap(actor: CurrentUser, shiftId: string, targetUserId: string) {
  const shift = await prisma.shift.findFirst({ where: { id: shiftId, companyId: actor.companyId } });
  if (!shift || shift.userId !== actor.id) throw new OpsError("Možete tražiti zamjenu samo svoje smjene.");
  if (targetUserId === actor.id) throw new OpsError("Odaberite drugog zaposlenika.");
  await companyEmployee(actor, targetUserId, shift.locationId);
  await prisma.shiftSwap.create({
    data: { companyId: actor.companyId, shiftId: shift.id, requestedById: actor.id, targetUserId, status: "PENDING" },
  });
}

export async function decideSwap(actor: CurrentUser, swapId: string, accept: boolean) {
  if (!manages(actor)) throw new OpsError("Nemate ovlast za zamjenu smjene.");
  const swap = await prisma.shiftSwap.findFirst({
    where: { id: swapId, companyId: actor.companyId, status: "PENDING" },
    include: { shift: true },
  });
  if (!swap) throw new OpsError("Zamjena nije pronađena.");
  locationGuard(actor, swap.shift.locationId);
  if (accept) {
    await companyEmployee(actor, swap.targetUserId, swap.shift.locationId);
    await prisma.$transaction([
      prisma.shift.update({ where: { id: swap.shiftId }, data: { userId: swap.targetUserId } }),
      prisma.shiftSwap.update({ where: { id: swap.id }, data: { status: "ACCEPTED" } }),
    ]);
    await audit(actor, "SHIFT_SWAP", "Shift", swap.shiftId, "Zamjena smjene je prihvaćena.");
  } else {
    await prisma.shiftSwap.update({ where: { id: swap.id }, data: { status: "REJECTED" } });
  }
}

export async function listSwaps(actor: CurrentUser) {
  if (!manages(actor)) return [];
  return prisma.shiftSwap.findMany({
    where: {
      companyId: actor.companyId,
      status: "PENDING",
      ...(actor.managesAllLocations ? {} : { shift: { locationId: { in: actor.locationIds } } }),
    },
    select: {
      id: true,
      createdAt: true,
      requestedBy: { select: { fullName: true } },
      target: { select: { fullName: true } },
      shift: { select: { startsAt: true, location: { select: { name: true } } } },
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function listTimeEntries(actor: CurrentUser, from: Date, to: Date) {
  const ownOnly = !manages(actor);
  return prisma.timeEntry.findMany({
    where: {
      companyId: actor.companyId,
      startedAt: { gte: from, lt: to },
      ...(ownOnly ? { userId: actor.id } : actor.managesAllLocations ? {} : { locationId: { in: actor.locationIds } }),
    },
    select: {
      id: true,
      kind: true,
      startedAt: true,
      endedAt: true,
      note: true,
      user: { select: { id: true, fullName: true, salaryCents: true } },
      location: { select: { id: true, name: true } },
    },
    orderBy: { startedAt: "desc" },
  });
}

export async function openClock(actor: CurrentUser) {
  return prisma.timeEntry.findFirst({
    where: { companyId: actor.companyId, userId: actor.id, kind: "CLOCK", endedAt: null },
    select: { id: true, startedAt: true, location: { select: { name: true } } },
  });
}

export async function clockIn(actor: CurrentUser, locationId: string) {
  const existing = await openClock(actor);
  if (existing) throw new OpsError("Dolazak je već evidentiran. Prvo evidentirajte odlazak.");
  const location = await prisma.location.findFirst({
    where: { id: locationId, companyId: actor.companyId, isActive: true },
    select: { id: true },
  });
  if (!location) throw new OpsError("Lokacija nije dostupna.");
  if (!actor.managesAllLocations && !actor.locationIds.includes(location.id)) {
    throw new OpsError("Niste dodijeljeni toj lokaciji.");
  }
  const created = await prisma.timeEntry.create({
    data: { companyId: actor.companyId, locationId: location.id, userId: actor.id, kind: "CLOCK", startedAt: new Date() },
  });
  await writeAudit(actor, "CLOCK_IN", "TimeEntry", created.id, "Evidentiran dolazak. Pomoćna evidencija bez biometrije i bez praćenja lokacije uređaja.");
}

export async function clockOut(actor: CurrentUser) {
  const existing = await openClock(actor);
  if (!existing) throw new OpsError("Nema otvorenog dolaska.");
  await prisma.timeEntry.update({ where: { id: existing.id }, data: { endedAt: new Date() } });
  await writeAudit(actor, "CLOCK_OUT", "TimeEntry", existing.id, "Evidentiran odlazak. Pomoćna evidencija bez biometrije i bez praćenja lokacije uređaja.");
}

export async function addTimeEntry(actor: CurrentUser, input: { userId: string; locationId: string; kind: TimeEntryKind; startedAt: Date; endedAt: Date; note: string }) {
  if (!manages(actor)) throw new OpsError("Nemate ovlast za evidenciju sati.");
  if (input.endedAt <= input.startedAt) throw new OpsError("Odlazak mora biti nakon dolaska.");
  await companyLocation(actor, input.locationId);
  await companyEmployee(actor, input.userId, input.locationId);
  await prisma.timeEntry.create({
    data: {
      companyId: actor.companyId,
      locationId: input.locationId,
      userId: input.userId,
      kind: input.kind,
      startedAt: input.startedAt,
      endedAt: input.endedAt,
      note: input.note || null,
    },
  });
}

const timeEntrySelect = {
  id: true,
  userId: true,
  locationId: true,
  kind: true,
  startedAt: true,
  endedAt: true,
  note: true,
  user: { select: { fullName: true } },
  location: { select: { name: true } },
} satisfies Prisma.TimeEntrySelect;

export async function saveGridTimeEntry(
  actor: CurrentUser,
  input: { id?: string; userId: string; locationId: string; kind: TimeEntryKind; startedAt: Date; endedAt: Date; note: string },
) {
  if (input.endedAt <= input.startedAt) throw new OpsError("Odlazak mora biti nakon dolaska.");
  const userId = manages(actor) ? input.userId : actor.id;
  if (userId !== input.userId && !manages(actor)) throw new OpsError("Možete upisivati samo vlastite sate.");
  if (!manages(actor) && input.userId !== actor.id) throw new OpsError("Možete upisivati samo vlastite sate.");
  if (!manages(actor) && !canMutateTimeEntry(actor, { userId, startedAt: input.startedAt })) {
    throw new OpsError(HISTORICAL_HOURS_MESSAGE);
  }
  await companyLocation(actor, input.locationId);
  await companyEmployee(actor, userId, input.locationId);
  if (!input.id) {
    return prisma.timeEntry.create({
      data: {
        companyId: actor.companyId,
        userId,
        locationId: input.locationId,
        kind: input.kind,
        startedAt: input.startedAt,
        endedAt: input.endedAt,
        note: input.note || null,
      },
      select: timeEntrySelect,
    });
  }
  const existing = await prisma.timeEntry.findFirst({
    where: { id: input.id, companyId: actor.companyId },
    select: { id: true, userId: true, locationId: true, startedAt: true, user: { select: { fullName: true } } },
  });
  if (!existing) throw new OpsError("Evidencija nije pronađena.");
  locationGuard(actor, existing.locationId);
  if (!canDeleteTimeEntry(actor, existing)) throw new OpsError("Možete uređivati samo vlastitu evidenciju.");
  if (!canMutateTimeEntry(actor, existing)) throw new OpsError(HISTORICAL_HOURS_MESSAGE);
  if (existing.userId !== userId) throw new OpsError("Zaposlenika na zapisu nije moguće promijeniti.");
  const saved = await prisma.timeEntry.update({
    where: { id: existing.id },
    data: {
      locationId: input.locationId,
      kind: input.kind,
      startedAt: input.startedAt,
      endedAt: input.endedAt,
      note: input.note || null,
    },
    select: timeEntrySelect,
  });
  await writeAudit(
    actor,
    "TIME_ENTRY_UPDATE",
    "TimeEntry",
    existing.id,
    `Izmijenjena evidencija sati: ${existing.user.fullName}, ${zagrebDay(existing.startedAt)}.`,
  );
  return saved;
}

export async function deleteTimeEntry(actor: CurrentUser, id: string) {
  const existing = await prisma.timeEntry.findFirst({
    where: { id, companyId: actor.companyId },
    select: { id: true, userId: true, locationId: true, startedAt: true, user: { select: { fullName: true } } },
  });
  if (!existing) throw new OpsError("Evidencija nije pronađena.");
  locationGuard(actor, existing.locationId);
  if (!canDeleteTimeEntry(actor, existing)) throw new OpsError("Možete brisati samo vlastitu evidenciju.");
  if (!canMutateTimeEntry(actor, existing)) throw new OpsError(HISTORICAL_HOURS_MESSAGE);
  const summary = `Obrisana evidencija sati: ${existing.user.fullName}, ${zagrebDay(existing.startedAt)}.`;
  await prisma.$transaction([
    prisma.timeEntry.delete({ where: { id: existing.id } }),
    prisma.auditLog.create({
      data: {
        companyId: actor.companyId,
        actorId: actor.id,
        action: "TIME_ENTRY_DELETE",
        entityType: "TimeEntry",
        entityId: existing.id,
        summary,
      },
    }),
  ]);
}

export function summarizeHours(entries: { kind: TimeEntryKind; startedAt: Date; endedAt: Date | null; user: { id: string; fullName: string }; location: { id: string; name: string } }[]) {
  const byUser = new Map<string, { name: string; clock: number; overtime: number }>();
  const byLocation = new Map<string, { name: string; clock: number; overtime: number }>();
  for (const entry of entries) {
    if (!entry.endedAt) continue;
    const minutes = minutesBetween(entry.startedAt, entry.endedAt);
    const user = byUser.get(entry.user.id) ?? { name: entry.user.fullName, clock: 0, overtime: 0 };
    const location = byLocation.get(entry.location.id) ?? { name: entry.location.name, clock: 0, overtime: 0 };
    if (entry.kind === "OVERTIME") {
      user.overtime += minutes;
      location.overtime += minutes;
    } else {
      user.clock += minutes;
      location.clock += minutes;
    }
    byUser.set(entry.user.id, user);
    byLocation.set(entry.location.id, location);
  }
  return { byUser: [...byUser.values()], byLocation: [...byLocation.values()] };
}

export async function salaryByLocation(actor: CurrentUser) {
  if (!canSeeSalary(actor.role)) return [];
  const memberships = await prisma.membership.findMany({
    where: {
      companyId: actor.companyId,
      status: "ACTIVE",
      ...actorMembershipScope(actor),
    },
    select: {
      locationId: true,
      location: { select: { name: true } },
      locations: { select: { locationId: true, location: { select: { id: true, name: true } } } },
      user: { select: { salaryCents: true } },
    },
  });
  const totals = new Map<string, number>();
  for (const membership of memberships) {
    const names = assignedLocations(membership, membership.location?.name ?? "Bez lokacije");
    const labels = names.length > 0 ? names.map((item) => item.name) : ["Bez lokacije"];
    for (const name of labels) {
      totals.set(name, (totals.get(name) ?? 0) + (membership.user.salaryCents ?? 0));
    }
  }
  return [...totals.entries()].map(([name, cents]) => ({ name, cents }));
}

export async function listTasks(actor: CurrentUser) {
  const where: Prisma.TaskWhereInput = { companyId: actor.companyId };
  if (!manages(actor)) where.assigneeId = actor.id;
  else if (!actor.managesAllLocations) {
    where.OR = [{ locationId: { in: actor.locationIds } }, { assigneeId: actor.id }];
  }
  return prisma.task.findMany({
    where,
    select: {
      id: true,
      title: true,
      details: true,
      dueOn: true,
      status: true,
      location: { select: { name: true } },
      assignee: { select: { fullName: true } },
    },
    orderBy: [{ status: "asc" }, { dueOn: "asc" }],
  });
}

export async function createTask(actor: CurrentUser, input: { title: string; details: string; locationId: string; assigneeId: string; dueOn: Date | null }) {
  if (!manages(actor)) throw new OpsError("Nemate ovlast za zadatke.");
  const title = input.title.trim();
  if (title.length < 2 || title.length > 140) throw new OpsError("Naslov zadatka mora imati 2 do 140 znakova.");
  if (input.locationId) await companyLocation(actor, input.locationId);
  if (input.assigneeId && input.locationId) await companyEmployee(actor, input.assigneeId, input.locationId);
  if (input.assigneeId && !input.locationId) {
    const member = await prisma.membership.findFirst({
      where: { userId: input.assigneeId, companyId: actor.companyId, status: "ACTIVE" },
      select: {
        locationId: true,
        locations: { select: { locationId: true } },
      },
    });
    if (!member) throw new OpsError("Zaposlenik nije pronađen.");
    if (!actor.managesAllLocations && assignedLocationIds(member).length > 0 && !overlapsLocations(member, actor.locationIds)) {
      throw new OpsError("Zaposlenik nije u vašem opsegu.");
    }
  }
  const task = await prisma.task.create({
    data: {
      companyId: actor.companyId,
      locationId: input.locationId || null,
      assigneeId: input.assigneeId || null,
      createdById: actor.id,
      title,
      details: input.details.trim() || null,
      dueOn: input.dueOn,
    },
  });
  await audit(actor, "TASK_CREATE", "Task", task.id, `Zadatak „${title}” je dodan.`);
}

export async function setTaskStatus(actor: CurrentUser, taskId: string, status: TaskStatus) {
  const task = await prisma.task.findFirst({ where: { id: taskId, companyId: actor.companyId } });
  if (!task) throw new OpsError("Zadatak nije pronađen.");
  if (!manages(actor) && task.assigneeId !== actor.id) throw new OpsError("Nemate ovlast za taj zadatak.");
  if (!manages(actor) && status !== "DONE") throw new OpsError("Možete samo označiti zadatak obavljenim.");
  if (task.locationId) locationGuard(actor, task.locationId);
  await prisma.task.update({ where: { id: task.id }, data: { status } });
}

const documentSelect = {
  id: true,
  title: true,
  fileName: true,
  mimeType: true,
  sizeBytes: true,
  category: true,
  expiresOn: true,
  issueDate: true,
  documentNumber: true,
  notes: true,
  createdAt: true,
  locationId: true,
  userId: true,
  supplierId: true,
  storagePath: true,
  restrictedToOwnerManager: true,
  location: { select: { name: true } },
  user: { select: { fullName: true } },
  supplier: { select: { name: true } },
} satisfies Prisma.DocumentSelect;

export async function listDocuments(actor: CurrentUser, filter: { q?: string; category?: DocumentCategory; expiring?: boolean }) {
  const docs = await prisma.document.findMany({
    where: documentWhere(actor, filter),
    select: documentSelect,
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return docs;
}

export async function getDocument(actor: CurrentUser, id: string) {
  const document = await prisma.document.findFirst({
    where: { id, ...documentWhere(actor, {}) },
    select: { ...documentSelect, events: { select: { id: true, summary: true, createdAt: true }, orderBy: { createdAt: "desc" } } },
  });
  return document;
}

export async function listEmployeeDocuments(actor: CurrentUser, employeeId: string) {
  return prisma.document.findMany({
    where: employeeDocumentWhere(actor, employeeId),
    select: documentSelect,
    orderBy: { createdAt: "desc" },
  });
}

function evidencijaWorkbookWhere(actor: CurrentUser): Prisma.DocumentWhereInput {
  return {
    AND: [
      documentWhere(actor, { category: "EVIDENCIJA_RADA" }),
      { storagePath: { not: null } },
    ],
  };
}

export async function listEvidencijaWorkbooks(actor: CurrentUser) {
  return prisma.document.findMany({
    where: evidencijaWorkbookWhere(actor),
    select: {
      id: true,
      title: true,
      fileName: true,
      mimeType: true,
      storagePath: true,
      user: { select: { fullName: true } },
    },
    orderBy: [{ user: { fullName: "asc" } }, { title: "asc" }],
  });
}

export async function countEvidencijaWorkbooks(actor: CurrentUser) {
  return prisma.document.count({ where: evidencijaWorkbookWhere(actor) });
}

async function assertDocumentLinks(actor: CurrentUser, input: { locationId: string; userId: string; supplierId: string }) {
  if (input.locationId) await companyLocation(actor, input.locationId);
  if (input.userId && input.locationId) await companyEmployee(actor, input.userId, input.locationId);
  else if (input.userId) {
    const membership = await prisma.membership.findFirst({
      where: { userId: input.userId, companyId: actor.companyId },
      select: { locationId: true, locations: { select: { locationId: true } } },
    });
    if (!membership) throw new OpsError("Zaposlenik nije u ovoj tvrtki.");
    if (!actor.managesAllLocations && assignedLocationIds(membership).length > 0 && !overlapsLocations(membership, actor.locationIds)) {
      throw new OpsError("Lokacija nije u vašem opsegu.");
    }
  }
  if (input.supplierId) {
    const supplier = await prisma.supplier.findFirst({ where: { id: input.supplierId, companyId: actor.companyId }, select: { id: true } });
    if (!supplier) throw new OpsError("Dobavljač nije pronađen.");
  }
}

export async function saveDocumentRecord(actor: CurrentUser, input: { id: string; locationId: string; userId: string; supplierId: string; category: DocumentCategory; title: string; fileName: string | null; storagePath: string | null; mimeType: string | null; sizeBytes: number | null; documentNumber: string; issueDate: Date | null; expiresOn: Date | null; notes: string; restrictedToOwnerManager?: boolean }) {
  if (!manages(actor)) throw new OpsError("Nemate ovlast za prijenos dokumenata.");
  await assertDocumentLinks(actor, input);
  const title = input.title.trim();
  if (title.length < 2) throw new OpsError("Naziv dokumenta je prekratak.");
  await prisma.document.create({
    data: {
      id: input.id,
      companyId: actor.companyId,
      locationId: input.locationId || null,
      userId: input.userId || null,
      supplierId: input.supplierId || null,
      uploadedById: actor.id,
      category: input.category,
      title,
      fileName: input.fileName,
      storagePath: input.storagePath,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      documentNumber: input.documentNumber.trim() || null,
      issueDate: input.issueDate,
      expiresOn: input.expiresOn,
      notes: input.notes.trim() || null,
      restrictedToOwnerManager:
        input.restrictedToOwnerManager ?? defaultRestrictedToOwnerManager({ category: input.category, userId: input.userId }),
      events: { create: { actorId: actor.id, summary: "Dokument je dodan." } },
    },
  });
  await audit(actor, "DOCUMENT_CREATE", "Document", input.id, `Dokument „${title}” je dodan.`);
}

export async function saveSanitaryCard(actor: CurrentUser, input: { id: string; userId: string; locationId: string; expiresOn: Date | null; fileName: string | null; storagePath: string | null; mimeType: string | null; sizeBytes: number | null }) {
  if (!manages(actor)) throw new OpsError("Nemate ovlast za dokument.");
  if (!input.userId) throw new OpsError("Odaberite zaposlenika.");
  if (!input.expiresOn) throw new OpsError("Unesite datum isteka sanitarne iskaznice.");
  await assertDocumentLinks(actor, { locationId: input.locationId, userId: input.userId, supplierId: "" });
  const existing = await prisma.document.findFirst({
    where: { companyId: actor.companyId, userId: input.userId, category: "SANITARNA" },
    orderBy: { updatedAt: "desc" },
  });
  if (existing) {
    await prisma.document.update({
      where: { id: existing.id },
      data: {
        expiresOn: input.expiresOn,
        locationId: input.locationId || existing.locationId,
        ...(input.storagePath ? { fileName: input.fileName, storagePath: input.storagePath, mimeType: input.mimeType, sizeBytes: input.sizeBytes } : {}),
        events: { create: { actorId: actor.id, summary: "Sanitarna iskaznica je ažurirana." } },
      },
    });
    return existing.id;
  }
  await saveDocumentRecord(actor, {
    id: input.id,
    locationId: input.locationId,
    userId: input.userId,
    supplierId: "",
    category: "SANITARNA",
    title: "Sanitarna iskaznica",
    fileName: input.fileName,
    storagePath: input.storagePath,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    documentNumber: "",
    issueDate: null,
    expiresOn: input.expiresOn,
    notes: "",
    restrictedToOwnerManager: false,
  });
  return input.id;
}

export async function updateDocument(actor: CurrentUser, id: string, input: { title: string; expiresOn: Date | null; issueDate: Date | null; category: DocumentCategory; supplierId: string; documentNumber: string; notes: string; restrictedToOwnerManager?: boolean }) {
  if (!manages(actor)) throw new OpsError("Nemate ovlast za dokument.");
  const document = await getDocument(actor, id);
  if (!document) throw new OpsError("Dokument nije pronađen.");
  await assertDocumentLinks(actor, { locationId: "", userId: "", supplierId: input.supplierId });
  const title = input.title.trim();
  if (title.length < 2) throw new OpsError("Naziv dokumenta je prekratak.");
  await prisma.document.update({
    where: { id: document.id },
    data: {
      title,
      expiresOn: input.expiresOn,
      issueDate: input.issueDate,
      category: input.category,
      supplierId: input.supplierId || null,
      documentNumber: input.documentNumber.trim() || null,
      notes: input.notes.trim() || null,
      ...(input.restrictedToOwnerManager !== undefined ? { restrictedToOwnerManager: input.restrictedToOwnerManager } : {}),
      events: { create: { actorId: actor.id, summary: "Podaci dokumenta su ažurirani." } },
    },
  });
  if (
    input.restrictedToOwnerManager !== undefined &&
    input.restrictedToOwnerManager !== document.restrictedToOwnerManager
  ) {
    await writeAudit(
      actor,
      "DOCUMENT_RESTRICTION",
      "Document",
      document.id,
      input.restrictedToOwnerManager
        ? `Dokument „${document.title}” je ograničen na vlasnika i voditelja.`
        : `Dokument „${document.title}” je otvoren zaposlenicima.`,
    );
  }
}

export async function updateDocumentRestriction(actor: CurrentUser, id: string, restrictedToOwnerManager: boolean) {
  if (!manages(actor)) throw new OpsError("Nemate ovlast za dokument.");
  const document = await getDocument(actor, id);
  if (!document) throw new OpsError("Dokument nije pronađen.");
  await prisma.document.update({
    where: { id: document.id },
    data: {
      restrictedToOwnerManager,
      events: { create: { actorId: actor.id, summary: restrictedToOwnerManager ? "Dokument je ograničen na vlasnika i voditelja." : "Dokument je vidljiv zaposleniku." } },
    },
  });
  await writeAudit(
    actor,
    "DOCUMENT_RESTRICTION",
    "Document",
    document.id,
    restrictedToOwnerManager
      ? `Dokument „${document.title}” je ograničen na vlasnika i voditelja.`
      : `Dokument „${document.title}” je otvoren zaposlenicima.`,
  );
}

export async function listExpiryAlerts(actor: CurrentUser, days: number) {
  const until = parseDateOnly(addIsoDays(zagrebDay(new Date()), days));
  const documents = await prisma.document.findMany({
    where: { ...documentWhere(actor, {}), expiresOn: { lte: until ?? undefined } },
    select: documentSelect,
    orderBy: { expiresOn: "asc" },
    take: 100,
  });
  const now = new Date();
  return documents.flatMap((document) => {
    const remaining = daysUntilExpiry(document.expiresOn, now);
    if (remaining === null || remaining > days || !document.expiresOn) return [];
    return [{
      id: document.id,
      title: document.title,
      category: document.category,
      categoryLabel: DOCUMENT_LABELS[document.category],
      expiresOn: document.expiresOn.toISOString().slice(0, 10),
      daysRemaining: remaining,
      status: remaining < 0 ? "expired" as const : "soon" as const,
      employeeName: document.user?.fullName ?? null,
      supplierName: document.supplier?.name ?? null,
    }];
  });
}

export async function sanitaryByUser(actor: CurrentUser, userIds: string[]) {
  const best = new Map<string, Date | null>();
  if (userIds.length === 0) return best;
  const documents = await prisma.document.findMany({
    where: { companyId: actor.companyId, userId: { in: userIds }, category: { in: ["SANITARNA", "SANITARY"] } },
    select: { userId: true, expiresOn: true },
  });
  for (const document of documents) {
    if (!document.userId) continue;
    const current = best.get(document.userId);
    if (current === undefined || (document.expiresOn && (!current || document.expiresOn > current))) {
      best.set(document.userId, document.expiresOn);
    }
  }
  return best;
}

export async function listNotices(actor: CurrentUser) {
  const where: Prisma.NoticeWhereInput = { companyId: actor.companyId };
  if (!actor.managesAllLocations) {
    where.OR = [{ locationId: null }, { locationId: { in: actor.locationIds.length ? actor.locationIds : ["___none___"] } }];
  }
  return prisma.notice.findMany({
    where,
    select: { id: true, title: true, body: true, createdAt: true, location: { select: { name: true } }, createdBy: { select: { fullName: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export async function createNotice(actor: CurrentUser, input: { title: string; body: string; locationId: string }) {
  if (!manages(actor)) throw new OpsError("Nemate ovlast za obavijesti.");
  const title = input.title.trim();
  const body = input.body.trim();
  if (title.length < 2 || title.length > 140) throw new OpsError("Naslov mora imati 2 do 140 znakova.");
  if (body.length < 2 || body.length > 4000) throw new OpsError("Tekst obavijesti nije ispravan.");
  if (input.locationId) await companyLocation(actor, input.locationId);
  const notice = await prisma.notice.create({
    data: {
      companyId: actor.companyId,
      locationId: input.locationId || null,
      createdById: actor.id,
      title,
      body,
    },
  });
  await audit(actor, "NOTICE_CREATE", "Notice", notice.id, `Obavijest „${title}” je objavljena.`);
}

export async function expiringDocumentCount(actor: CurrentUser) {
  const alerts = await listExpiryAlerts(actor, EXPIRY_WARNING_DAYS);
  return alerts.length;
}

async function audit(actor: CurrentUser, action: string, entityType: string, entityId: string, summary: string) {
  await writeAudit(actor, action, entityType, entityId, summary);
}
