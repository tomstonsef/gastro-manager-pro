import "server-only";
import type { Prisma } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { parseDateOnly } from "@/lib/employee-input";
import {
  DEFAULT_HACCP_CHECKLISTS,
  HACCP_HISTORICAL_MESSAGE,
  employeeMayMutateHaccpDate,
  isHaccpCategory,
  isHaccpChecklistKind,
  isHaccpDecision,
  isHaccpSlot,
  isOutOfRange,
  mergeHaccpDeliverySuppliers,
  parseTempC,
  requireCorrectiveAction,
  requireDeliveryCorrective,
  deliveryNeedsCorrective,
  type HaccpChecklistKindName,
  type HaccpEquipmentCategoryName,
  type HaccpTempSlotName,
} from "@/lib/haccp-rules";
import { addIsoDays, mondayOf, zagrebDay } from "@/lib/ops-rules";
import { canExportHaccp, canLogHaccp, canManageHaccp } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export class HaccpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HaccpError";
  }
}

function decimalNumber(value: Prisma.Decimal | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  return Number(value);
}

function locationGuard(actor: CurrentUser, locationId: string) {
  if (!actor.managesAllLocations && !actor.locationIds.includes(locationId)) {
    throw new HaccpError("Lokacija nije u vašem opsegu.");
  }
}

function locationScope(actor: CurrentUser, locationId?: string): { locationId?: string | { in: string[] } } {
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
  if (!location) throw new HaccpError("Lokacija nije dostupna.");
  locationGuard(actor, location.id);
  return location;
}

function assertLogger(actor: CurrentUser) {
  if (!canLogHaccp(actor.role)) throw new HaccpError("Nemate ovlast za HACCP evidenciju.");
}

function assertManager(actor: CurrentUser) {
  if (!canManageHaccp(actor.role)) throw new HaccpError("Nemate ovlast za upravljanje HACCP postavkama.");
}

function assertTodayOrManager(actor: CurrentUser, dateIso: string) {
  if (canManageHaccp(actor.role)) return;
  if (!employeeMayMutateHaccpDate(dateIso, zagrebDay(new Date()))) {
    throw new HaccpError(HACCP_HISTORICAL_MESSAGE);
  }
}

export async function haccpLocations(actor: CurrentUser) {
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

export async function listEquipment(actor: CurrentUser, locationId?: string, activeOnly = false) {
  assertLogger(actor);
  return prisma.haccpEquipment.findMany({
    where: {
      companyId: actor.companyId,
      ...locationScope(actor, locationId),
      ...(activeOnly ? { isActive: true } : {}),
    },
    include: { location: { select: { name: true } } },
    orderBy: [{ location: { name: "asc" } }, { name: "asc" }],
  });
}

export async function saveEquipment(
  actor: CurrentUser,
  input: {
    id?: string;
    locationId: string;
    name: string;
    category: string;
    minTempC: unknown;
    maxTempC: unknown;
    isActive: boolean;
  },
) {
  assertManager(actor);
  await companyLocation(actor, input.locationId);
  const name = input.name.trim();
  if (name.length < 2 || name.length > 80) throw new HaccpError("Naziv uređaja mora imati 2 do 80 znakova.");
  if (!isHaccpCategory(input.category)) throw new HaccpError("Kategorija uređaja nije ispravna.");
  const minTempC = input.minTempC === "" || input.minTempC === null || input.minTempC === undefined ? null : parseTempC(input.minTempC);
  const maxTempC = input.maxTempC === "" || input.maxTempC === null || input.maxTempC === undefined ? null : parseTempC(input.maxTempC);
  if (input.minTempC !== "" && input.minTempC !== null && input.minTempC !== undefined && minTempC === null) {
    throw new HaccpError("Minimalna temperatura nije ispravna.");
  }
  if (input.maxTempC !== "" && input.maxTempC !== null && input.maxTempC !== undefined && maxTempC === null) {
    throw new HaccpError("Maksimalna temperatura nije ispravna.");
  }
  if (minTempC !== null && maxTempC !== null && minTempC > maxTempC) {
    throw new HaccpError("Minimalna temperatura ne smije biti viša od maksimalne.");
  }
  if (input.id) {
    const existing = await prisma.haccpEquipment.findFirst({
      where: { id: input.id, companyId: actor.companyId },
    });
    if (!existing) throw new HaccpError("Uređaj nije pronađen.");
    locationGuard(actor, existing.locationId);
    const updated = await prisma.haccpEquipment.update({
      where: { id: existing.id },
      data: {
        locationId: input.locationId,
        name,
        category: input.category as HaccpEquipmentCategoryName,
        minTempC,
        maxTempC,
        isActive: input.isActive,
      },
    });
    await writeAudit(actor, "HACCP_EQUIPMENT_UPDATE", "HaccpEquipment", updated.id, `Uređaj „${name}” je ažuriran.`);
    return updated;
  }
  const created = await prisma.haccpEquipment.create({
    data: {
      companyId: actor.companyId,
      locationId: input.locationId,
      name,
      category: input.category as HaccpEquipmentCategoryName,
      minTempC,
      maxTempC,
      isActive: input.isActive,
    },
  });
  await writeAudit(actor, "HACCP_EQUIPMENT_CREATE", "HaccpEquipment", created.id, `Uređaj „${name}” je dodan.`);
  return created;
}

export async function deleteEquipment(actor: CurrentUser, id: string) {
  assertManager(actor);
  const existing = await prisma.haccpEquipment.findFirst({ where: { id, companyId: actor.companyId } });
  if (!existing) throw new HaccpError("Uređaj nije pronađen.");
  locationGuard(actor, existing.locationId);
  await prisma.haccpEquipment.delete({ where: { id: existing.id } });
  await writeAudit(actor, "HACCP_EQUIPMENT_DELETE", "HaccpEquipment", existing.id, `Uređaj „${existing.name}” je obrisan.`);
}

export async function listTempLogs(actor: CurrentUser, input: { locationId?: string; from: string; to: string; slot?: string }) {
  assertLogger(actor);
  const from = parseDateOnly(input.from);
  const to = parseDateOnly(input.to);
  if (!from || !to) throw new HaccpError("Raspon datuma nije ispravan.");
  return prisma.haccpTempLog.findMany({
    where: {
      companyId: actor.companyId,
      ...locationScope(actor, input.locationId),
      logDate: { gte: from, lte: to },
      ...(input.slot && isHaccpSlot(input.slot) ? { slot: input.slot } : {}),
    },
    include: {
      equipment: { select: { id: true, name: true, category: true, minTempC: true, maxTempC: true } },
      recordedBy: { select: { fullName: true } },
      location: { select: { name: true } },
    },
    orderBy: [{ logDate: "asc" }, { slot: "asc" }, { equipment: { name: "asc" } }],
  });
}

export async function saveTempLogs(
  actor: CurrentUser,
  input: {
    locationId: string;
    logDate: string;
    slot: string;
    readings: { equipmentId: string; temperatureC: unknown; correctiveAction?: string }[];
  },
) {
  assertLogger(actor);
  await companyLocation(actor, input.locationId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.logDate)) throw new HaccpError("Datum nije ispravan.");
  assertTodayOrManager(actor, input.logDate);
  if (!isHaccpSlot(input.slot)) throw new HaccpError("Termin mjerenja nije ispravan.");
  const logDate = parseDateOnly(input.logDate);
  if (!logDate) throw new HaccpError("Datum nije ispravan.");
  if (input.readings.length === 0) throw new HaccpError("Unesite barem jednu temperaturu.");
  const equipment = await prisma.haccpEquipment.findMany({
    where: { companyId: actor.companyId, locationId: input.locationId, isActive: true },
  });
  const byId = new Map(equipment.map((row) => [row.id, row]));
  const saved = [];
  for (const reading of input.readings) {
    const device = byId.get(reading.equipmentId);
    if (!device) throw new HaccpError("Uređaj nije aktivan na ovoj lokaciji.");
    const temperatureC = parseTempC(reading.temperatureC);
    if (temperatureC === null) throw new HaccpError(`Temperatura za „${device.name}” nije ispravna.`);
    const minTempC = decimalNumber(device.minTempC);
    const maxTempC = decimalNumber(device.maxTempC);
    const outOfRange = isOutOfRange(temperatureC, minTempC, maxTempC);
    const correctiveError = requireCorrectiveAction(outOfRange, reading.correctiveAction ?? "");
    if (correctiveError) throw new HaccpError(correctiveError);
    const existing = await prisma.haccpTempLog.findUnique({
      where: { equipmentId_logDate_slot: { equipmentId: device.id, logDate, slot: input.slot as HaccpTempSlotName } },
    });
    if (existing && !canManageHaccp(actor.role)) {
      assertTodayOrManager(actor, input.logDate);
    }
    const data = {
      temperatureC,
      outOfRange,
      correctiveAction: (reading.correctiveAction ?? "").trim() || null,
      recordedById: actor.id,
      recordedAt: new Date(),
    };
    const row = existing
      ? await prisma.haccpTempLog.update({ where: { id: existing.id }, data })
      : await prisma.haccpTempLog.create({
          data: {
            companyId: actor.companyId,
            locationId: input.locationId,
            equipmentId: device.id,
            logDate,
            slot: input.slot as HaccpTempSlotName,
            ...data,
          },
        });
    saved.push(row);
    await writeAudit(
      actor,
      existing ? "HACCP_TEMP_UPDATE" : "HACCP_TEMP_CREATE",
      "HaccpTempLog",
      row.id,
      `Temperatura ${device.name} · ${input.slot} · ${temperatureC} °C${outOfRange ? " · izvan raspona" : ""}.`,
    );
  }
  return saved;
}

export async function deleteTempLog(actor: CurrentUser, id: string) {
  assertManager(actor);
  const existing = await prisma.haccpTempLog.findFirst({
    where: { id, companyId: actor.companyId },
    include: { equipment: { select: { name: true } } },
  });
  if (!existing) throw new HaccpError("Unos temperature nije pronađen.");
  locationGuard(actor, existing.locationId);
  await prisma.haccpTempLog.delete({ where: { id: existing.id } });
  await writeAudit(actor, "HACCP_TEMP_DELETE", "HaccpTempLog", existing.id, `Obrisan unos temperature za ${existing.equipment.name}.`);
}

export async function listDeliverySuppliers(actor: CurrentUser): Promise<string[]> {
  assertLogger(actor);
  const [suppliers, receipts, deliveries] = await Promise.all([
    prisma.supplier.findMany({
      where: { companyId: actor.companyId },
      select: { name: true },
      orderBy: { name: "asc" },
    }),
    prisma.goodsReceipt.groupBy({
      by: ["supplierName"],
      where: { companyId: actor.companyId, supplierName: { not: null } },
    }),
    prisma.haccpDeliveryLog.groupBy({
      by: ["supplierName"],
      where: { companyId: actor.companyId },
    }),
  ]);
  return mergeHaccpDeliverySuppliers(
    suppliers.map((row) => row.name),
    [
      ...receipts.map((row) => row.supplierName),
      ...deliveries.map((row) => row.supplierName),
    ],
  );
}

export async function listDeliveries(actor: CurrentUser, input: { locationId?: string; from: string; to: string }) {
  assertLogger(actor);
  const from = parseDateOnly(input.from);
  const toExclusive = parseDateOnly(addIsoDays(input.to, 1));
  if (!from || !toExclusive) throw new HaccpError("Raspon datuma nije ispravan.");
  return prisma.haccpDeliveryLog.findMany({
    where: {
      companyId: actor.companyId,
      ...locationScope(actor, input.locationId),
      receivedAt: { gte: from, lt: toExclusive },
    },
    include: {
      recordedBy: { select: { fullName: true } },
      location: { select: { name: true } },
    },
    orderBy: { receivedAt: "desc" },
  });
}

export async function saveDelivery(
  actor: CurrentUser,
  input: {
    locationId: string;
    supplierName: string;
    foodCategory: string;
    receivedTempC: unknown;
    packagingOk: boolean;
    vehicleHygieneOk: boolean;
    expiryChecked: boolean;
    decision: string;
    correctiveAction: string;
  },
) {
  assertLogger(actor);
  await companyLocation(actor, input.locationId);
  const supplierName = input.supplierName.trim();
  const foodCategory = input.foodCategory.trim();
  if (supplierName.length < 2) throw new HaccpError("Naziv dobavljača je prekratak.");
  if (foodCategory.length < 2) throw new HaccpError("Kategorija namirnice je prekratka.");
  if (!isHaccpDecision(input.decision)) throw new HaccpError("Odluka o prijemu nije ispravna.");
  const receivedTempC = input.receivedTempC === "" || input.receivedTempC === null || input.receivedTempC === undefined
    ? null
    : parseTempC(input.receivedTempC);
  if (input.receivedTempC !== "" && input.receivedTempC !== null && input.receivedTempC !== undefined && receivedTempC === null) {
    throw new HaccpError("Temperatura prijema nije ispravna.");
  }
  const needs = deliveryNeedsCorrective({
    decision: input.decision,
    packagingOk: input.packagingOk,
    vehicleHygieneOk: input.vehicleHygieneOk,
    expiryChecked: input.expiryChecked,
  });
  const correctiveError = requireDeliveryCorrective(needs, input.correctiveAction);
  if (correctiveError) throw new HaccpError(correctiveError);
  const created = await prisma.haccpDeliveryLog.create({
    data: {
      companyId: actor.companyId,
      locationId: input.locationId,
      supplierName,
      foodCategory,
      receivedTempC,
      packagingOk: input.packagingOk,
      vehicleHygieneOk: input.vehicleHygieneOk,
      expiryChecked: input.expiryChecked,
      decision: input.decision,
      correctiveAction: input.correctiveAction.trim() || null,
      recordedById: actor.id,
    },
  });
  await writeAudit(actor, "HACCP_DELIVERY_CREATE", "HaccpDeliveryLog", created.id, `Prijem robe od ${supplierName} · ${input.decision}.`);
  return created;
}

export async function deleteDelivery(actor: CurrentUser, id: string) {
  assertManager(actor);
  const existing = await prisma.haccpDeliveryLog.findFirst({ where: { id, companyId: actor.companyId } });
  if (!existing) throw new HaccpError("Zapis prijema nije pronađen.");
  locationGuard(actor, existing.locationId);
  await prisma.haccpDeliveryLog.delete({ where: { id: existing.id } });
  await writeAudit(actor, "HACCP_DELIVERY_DELETE", "HaccpDeliveryLog", existing.id, `Obrisan prijem robe od ${existing.supplierName}.`);
}

export async function ensureDefaultChecklists(actor: CurrentUser, locationId: string) {
  assertLogger(actor);
  await companyLocation(actor, locationId);
  for (const kind of Object.keys(DEFAULT_HACCP_CHECKLISTS) as HaccpChecklistKindName[]) {
    const existing = await prisma.haccpChecklistTemplate.findUnique({
      where: { locationId_kind: { locationId, kind } },
    });
    if (existing) continue;
    const preset = DEFAULT_HACCP_CHECKLISTS[kind];
    const created = await prisma.haccpChecklistTemplate.create({
      data: {
        companyId: actor.companyId,
        locationId,
        kind,
        title: preset.title,
        items: { create: preset.items.map((label, index) => ({ label, sortOrder: index })) },
      },
    });
    await writeAudit(actor, "HACCP_CHECKLIST_SEED", "HaccpChecklistTemplate", created.id, `Zadani predložak „${preset.title}” je stvoren.`);
  }
}

export async function listChecklistTemplates(actor: CurrentUser, locationId: string) {
  assertLogger(actor);
  await companyLocation(actor, locationId);
  await ensureDefaultChecklists(actor, locationId);
  return prisma.haccpChecklistTemplate.findMany({
    where: { companyId: actor.companyId, locationId },
    include: { items: { orderBy: { sortOrder: "asc" } } },
    orderBy: { kind: "asc" },
  });
}

export async function saveChecklistTemplate(
  actor: CurrentUser,
  input: { locationId: string; kind: string; title: string; items: string[] },
) {
  assertManager(actor);
  await companyLocation(actor, input.locationId);
  if (!isHaccpChecklistKind(input.kind)) throw new HaccpError("Vrsta check-liste nije ispravna.");
  const title = input.title.trim();
  const items = input.items.map((item) => item.trim()).filter(Boolean);
  if (title.length < 2) throw new HaccpError("Naziv check-liste je prekratak.");
  if (items.length === 0) throw new HaccpError("Check-lista mora imati barem jednu stavku.");
  const existing = await prisma.haccpChecklistTemplate.findUnique({
    where: { locationId_kind: { locationId: input.locationId, kind: input.kind } },
  });
  const template = existing
    ? await prisma.haccpChecklistTemplate.update({
        where: { id: existing.id },
        data: { title, isActive: true },
      })
    : await prisma.haccpChecklistTemplate.create({
        data: {
          companyId: actor.companyId,
          locationId: input.locationId,
          kind: input.kind,
          title,
        },
      });
  await prisma.haccpChecklistItem.deleteMany({ where: { templateId: template.id } });
  await prisma.haccpChecklistItem.createMany({
    data: items.map((label, index) => ({ templateId: template.id, label, sortOrder: index })),
  });
  await writeAudit(
    actor,
    existing ? "HACCP_CHECKLIST_UPDATE" : "HACCP_CHECKLIST_CREATE",
    "HaccpChecklistTemplate",
    template.id,
    `Predložak „${title}” je spremljen.`,
  );
  return template;
}

function runDateFor(kind: HaccpChecklistKindName, dateIso: string): string {
  return kind === "WEEKLY_CLEANING" ? mondayOf(dateIso) : dateIso;
}

export async function loadChecklistRun(actor: CurrentUser, locationId: string, kind: string, dateIso: string) {
  assertLogger(actor);
  if (!isHaccpChecklistKind(kind)) throw new HaccpError("Vrsta check-liste nije ispravna.");
  const templates = await listChecklistTemplates(actor, locationId);
  const template = templates.find((row) => row.kind === kind);
  if (!template) throw new HaccpError("Predložak check-liste nije pronađen.");
  const runDateIso = runDateFor(kind, dateIso);
  const runDate = parseDateOnly(runDateIso);
  if (!runDate) throw new HaccpError("Datum nije ispravan.");
  const run = await prisma.haccpChecklistRun.findUnique({
    where: { locationId_kind_runDate: { locationId, kind, runDate } },
    include: {
      items: { orderBy: { sortOrder: "asc" } },
      recordedBy: { select: { fullName: true } },
    },
  });
  return { template, run, runDateIso };
}

export async function saveChecklistRun(
  actor: CurrentUser,
  input: {
    locationId: string;
    kind: string;
    dateIso: string;
    notes: string;
    items: { itemId?: string; label: string; checked: boolean; note?: string }[];
  },
) {
  assertLogger(actor);
  await companyLocation(actor, input.locationId);
  if (!isHaccpChecklistKind(input.kind)) throw new HaccpError("Vrsta check-liste nije ispravna.");
  const runDateIso = runDateFor(input.kind, input.dateIso);
  assertTodayOrManager(actor, input.kind === "WEEKLY_CLEANING" ? input.dateIso : runDateIso);
  if (input.kind === "WEEKLY_CLEANING" && !canManageHaccp(actor.role)) {
    const today = zagrebDay(new Date());
    if (mondayOf(today) !== runDateIso) throw new HaccpError(HACCP_HISTORICAL_MESSAGE);
  }
  const { template } = await loadChecklistRun(actor, input.locationId, input.kind, input.dateIso);
  const runDate = parseDateOnly(runDateIso);
  if (!runDate) throw new HaccpError("Datum nije ispravan.");
  const items = (input.items.length > 0 ? input.items : template.items.map((item) => ({
    itemId: item.id,
    label: item.label,
    checked: false,
    note: "",
  }))).map((item, index) => ({
    itemId: item.itemId || null,
    label: item.label.trim() || template.items[index]?.label || "Stavka",
    checked: Boolean(item.checked),
    note: (item.note ?? "").trim() || null,
    sortOrder: index,
  }));
  const allChecked = items.length > 0 && items.every((item) => item.checked);
  const existing = await prisma.haccpChecklistRun.findUnique({
    where: { locationId_kind_runDate: { locationId: input.locationId, kind: input.kind, runDate } },
  });
  const run = existing
    ? await prisma.haccpChecklistRun.update({
        where: { id: existing.id },
        data: {
          notes: input.notes.trim() || null,
          recordedById: actor.id,
          completedAt: allChecked ? new Date() : null,
        },
      })
    : await prisma.haccpChecklistRun.create({
        data: {
          companyId: actor.companyId,
          locationId: input.locationId,
          templateId: template.id,
          kind: input.kind,
          runDate,
          notes: input.notes.trim() || null,
          recordedById: actor.id,
          completedAt: allChecked ? new Date() : null,
        },
      });
  await prisma.haccpChecklistRunItem.deleteMany({ where: { runId: run.id } });
  await prisma.haccpChecklistRunItem.createMany({
    data: items.map((item) => ({ ...item, runId: run.id })),
  });
  await writeAudit(
    actor,
    existing ? "HACCP_CHECKLIST_RUN_UPDATE" : "HACCP_CHECKLIST_RUN_CREATE",
    "HaccpChecklistRun",
    run.id,
    `Check-lista ${template.title} za ${runDateIso} je spremljena.`,
  );
  return run;
}

export async function listChecklistRuns(actor: CurrentUser, input: { locationId?: string; from: string; to: string }) {
  assertLogger(actor);
  const from = parseDateOnly(input.from);
  const to = parseDateOnly(input.to);
  if (!from || !to) throw new HaccpError("Raspon datuma nije ispravan.");
  return prisma.haccpChecklistRun.findMany({
    where: {
      companyId: actor.companyId,
      ...locationScope(actor, input.locationId),
      runDate: { gte: from, lte: to },
    },
    include: {
      items: { orderBy: { sortOrder: "asc" } },
      recordedBy: { select: { fullName: true } },
      location: { select: { name: true } },
      template: { select: { title: true } },
    },
    orderBy: [{ runDate: "asc" }, { kind: "asc" }],
  });
}

export async function todayHaccpStatus(actor: CurrentUser) {
  if (!canLogHaccp(actor.role)) return [];
  const today = zagrebDay(new Date());
  const locations = await haccpLocations(actor);
  const from = parseDateOnly(today);
  if (!from) return [];
  const weekStart = parseDateOnly(mondayOf(today));
  const results = [];
  for (const location of locations) {
    const [equipment, logs, opening, closing] = await Promise.all([
      prisma.haccpEquipment.count({ where: { companyId: actor.companyId, locationId: location.id, isActive: true } }),
      prisma.haccpTempLog.findMany({
        where: { companyId: actor.companyId, locationId: location.id, logDate: from },
        select: { slot: true, outOfRange: true, equipmentId: true },
      }),
      prisma.haccpChecklistRun.findUnique({
        where: { locationId_kind_runDate: { locationId: location.id, kind: "OPENING", runDate: from } },
        select: { completedAt: true },
      }),
      prisma.haccpChecklistRun.findUnique({
        where: { locationId_kind_runDate: { locationId: location.id, kind: "CLOSING", runDate: from } },
        select: { completedAt: true },
      }),
    ]);
    const morning = equipment > 0 && logs.filter((row) => row.slot === "MORNING").length >= equipment;
    const evening = equipment > 0 && logs.filter((row) => row.slot === "EVENING").length >= equipment;
    results.push({
      locationId: location.id,
      locationName: location.name,
      equipment,
      morningLogged: morning,
      eveningLogged: evening,
      openingDone: Boolean(opening?.completedAt),
      closingDone: Boolean(closing?.completedAt),
      outOfRange: logs.filter((row) => row.outOfRange).length,
      weekStart: weekStart ? mondayOf(today) : today,
    });
  }
  return results;
}

export async function haccpExportBundle(actor: CurrentUser, input: { locationId?: string; from: string; to: string }) {
  if (!canExportHaccp(actor.role)) throw new HaccpError("Nemate ovlast za izvoz HACCP evidencije.");
  const locations = await haccpLocations(actor);
  const location = input.locationId ? locations.find((row) => row.id === input.locationId) : locations[0];
  if (input.locationId && !location) throw new HaccpError("Lokacija nije u vašem opsegu.");
  const [equipment, temps, deliveries, checklists] = await Promise.all([
    listEquipment(actor, input.locationId, false),
    listTempLogs(actor, input),
    listDeliveries(actor, input),
    listChecklistRuns(actor, input),
  ]);
  return {
    companyName: actor.companyName,
    location,
    locations,
    from: input.from,
    to: input.to,
    equipment,
    temps,
    deliveries,
    checklists,
  };
}
