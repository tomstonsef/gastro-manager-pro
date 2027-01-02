import "server-only";
import bcrypt from "bcryptjs";
import type { Prisma } from "@prisma/client";
import { cookies } from "next/headers";
import type { CurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import {
  CLOCK_KIOSK_COOKIE,
  CLOCK_QR_TTL_MS,
  ClockCryptoError,
  clockEncryptionKey,
  decryptClockPayload,
  encryptClockPayload,
  hashSecret,
  hmacIndex,
  newDeviceToken,
  newNonce,
  pdfFooterHash,
  requireClockKey,
  signQrTicket,
  verifyQrTicket,
  type ClockPayload,
} from "@/lib/clock-crypto";
import {
  CLOCK_PIN_COMPANY_MAX,
  CLOCK_PIN_IP_MAX,
  CLOCK_PIN_IP_WINDOW_MS,
  CLOCK_PIN_LOCKOUT_MS,
  CLOCK_PIN_MAX_ATTEMPTS,
  clockConfirmation,
  nextClockKind,
} from "@/lib/clock-kiosk-rules";
import { parseZagrebInput, zagrebDayRange, zagrebLocalToDate } from "@/lib/clock-time";
import { isMissingRelation } from "@/lib/errors";
import { countRecentFailures, recordAttempt } from "@/lib/attempts";
import { resolveAuthSecret } from "@/lib/auth-secret";
import { hashIp } from "@/lib/ip";
import { loadLabourWarnings } from "@/lib/roster-plan";
import { addIsoDays, mondayOf, zagrebDay, zagrebTime } from "@/lib/ops-rules";
import { canManageCompany, canManageEmployees } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { utcDate } from "@/lib/phase2-rules";

type Db = typeof prisma | Prisma.TransactionClient;

export class ClockKioskError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClockKioskError";
  }
}

export function clockModuleReady(): { sql: boolean; key: boolean } {
  return { sql: true, key: Boolean(clockEncryptionKey()) };
}

export function canActivateKiosk(role: CurrentUser["role"]): boolean {
  return role === "OWNER" || role === "MANAGER";
}

export async function hasClockOverview(actor: CurrentUser): Promise<boolean> {
  try {
    const grant = await prisma.clockOverviewGrant.findUnique({
      where: { companyId_userId: { companyId: actor.companyId, userId: actor.id } },
    });
    return Boolean(grant);
  } catch (error) {
    if (isMissingRelation(error)) return false;
    throw error;
  }
}

export async function requireClockOverview(actor: CurrentUser) {
  if (!(await hasClockOverview(actor))) throw new ClockKioskError("Nemate ovlast za pregled prijava.");
}

function assertKey() {
  if (!clockEncryptionKey()) throw new ClockKioskError("Nedostaje CLOCK_ENCRYPTION_KEY. Vlasnik ga mora dodati u Vercel.");
}

export async function activateKiosk(actor: CurrentUser, locationId: string, name?: string) {
  if (!canActivateKiosk(actor.role)) throw new ClockKioskError("Kiosk aktiviraju vlasnik i voditelj.");
  assertKey();
  const location = await prisma.location.findFirst({
    where: { id: locationId, companyId: actor.companyId, isActive: true },
  });
  if (!location) throw new ClockKioskError("Lokacija nije pronađena.");
  if (!actor.managesAllLocations && !actor.locationIds.includes(location.id)) {
    throw new ClockKioskError("Lokacija nije u vašem opsegu.");
  }
  const token = newDeviceToken();
  const device = await prisma.clockKioskDevice.create({
    data: {
      companyId: actor.companyId,
      locationId: location.id,
      name: name?.trim() || `Kiosk ${location.name}`,
      tokenHash: hashSecret(token),
      activatedById: actor.id,
    },
  });
  await writeAudit(actor, "KIOSK_ACTIVATE", "ClockKioskDevice", device.id, `Aktiviran kiosk za ${location.name}`);
  return { deviceId: device.id, token, locationName: location.name };
}

export async function readKioskDevice() {
  const store = await cookies();
  const token = store.get(CLOCK_KIOSK_COOKIE)?.value;
  if (!token) return null;
  try {
    const device = await prisma.clockKioskDevice.findUnique({
      where: { tokenHash: hashSecret(token) },
      include: { location: { select: { id: true, name: true } } },
    });
    if (!device || device.revokedAt) return null;
    await prisma.clockKioskDevice.update({ where: { id: device.id }, data: { lastSeenAt: new Date() } });
    return device;
  } catch (error) {
    if (isMissingRelation(error)) return null;
    throw error;
  }
}

export function kioskCookie(token: string) {
  return {
    name: CLOCK_KIOSK_COOKIE,
    value: token,
    options: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax" as const,
      path: "/",
      maxAge: 60 * 60 * 24 * 730,
    },
  };
}

export async function issueKioskQr(device: { id: string; companyId: string; locationId: string }) {
  assertKey();
  const nonce = newNonce();
  const exp = Date.now() + CLOCK_QR_TTL_MS;
  // Expired nonces are useless; drop anything older than an hour so the table stays small.
  await prisma.clockQrNonce.deleteMany({
    where: { deviceId: device.id, expiresAt: { lt: new Date(Date.now() - 60 * 60 * 1000) } },
  });
  await prisma.clockQrNonce.create({
    data: {
      companyId: device.companyId,
      locationId: device.locationId,
      deviceId: device.id,
      nonceHash: hashSecret(nonce),
      expiresAt: new Date(exp),
    },
  });
  const ticket = signQrTicket({ locationId: device.locationId, deviceId: device.id, nonce, exp });
  return { ticket, expiresAt: new Date(exp).toISOString(), ttlMs: CLOCK_QR_TTL_MS };
}

async function consumeNonce(ticketToken: string) {
  const ticket = verifyQrTicket(ticketToken);
  if (!ticket) throw new ClockKioskError("QR kod je istekao. Skenirajte novi kod.");
  const row = await prisma.clockQrNonce.findUnique({ where: { nonceHash: hashSecret(ticket.nonce) } });
  if (!row) throw new ClockKioskError("QR kod je već iskorišten ili istekao.");
  if (row.deviceId !== ticket.deviceId || row.locationId !== ticket.locationId) {
    throw new ClockKioskError("QR kod ne odgovara ovom kiosku.");
  }
  // Conditional update: only one concurrent request can flip usedAt from null.
  const claimed = await prisma.clockQrNonce.updateMany({
    where: { id: row.id, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (claimed.count !== 1) throw new ClockKioskError("QR kod je već iskorišten ili istekao.");
  return ticket;
}

async function findUserByPin(companyId: string, pin: string) {
  const memberships = await prisma.membership.findMany({
    where: { companyId, status: "ACTIVE" },
    include: { user: { select: { id: true, pinHash: true, failedPinAttempts: true, pinLockedUntil: true, fullName: true } } },
  });
  // One person can hold several memberships in the same company; count them once.
  const seen = new Map<string, (typeof memberships)[number]["user"]>();
  for (const membership of memberships) {
    if (seen.has(membership.user.id)) continue;
    if (await bcrypt.compare(pin, membership.user.pinHash)) seen.set(membership.user.id, membership.user);
  }
  if (seen.size !== 1) return null;
  return [...seen.values()][0]!;
}

async function assertPinRateLimit(ip: string, userId?: string) {
  const ipHash = hashIp(ip, resolveAuthSecret());
  const failures = await countRecentFailures(ipHash, "CLOCK_PIN", CLOCK_PIN_IP_WINDOW_MS);
  if (failures >= CLOCK_PIN_IP_MAX) throw new ClockKioskError("Previše pokušaja. Pričekajte 15 minuta.");
  if (!userId) return ipHash;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { failedPinAttempts: true, pinLockedUntil: true } });
  if (user?.pinLockedUntil && user.pinLockedUntil.getTime() > Date.now()) {
    throw new ClockKioskError("PIN je privremeno zaključan.");
  }
  return ipHash;
}

async function recordPinFailure(keys: string[], userId?: string) {
  for (const ipHash of keys) {
    await recordAttempt({ ipHash, kind: "CLOCK_PIN", success: false, userId });
  }
  if (!userId) return;
  const user = await prisma.user.update({
    where: { id: userId },
    data: { failedPinAttempts: { increment: 1 } },
    select: { failedPinAttempts: true },
  });
  if (user.failedPinAttempts >= CLOCK_PIN_MAX_ATTEMPTS) {
    await prisma.user.update({
      where: { id: userId },
      data: { pinLockedUntil: new Date(Date.now() + CLOCK_PIN_LOCKOUT_MS), failedPinAttempts: 0 },
    });
  }
}

async function writeClockEvent(input: {
  companyId: string;
  locationId: string;
  userId: string;
  deviceId: string | null;
  kind: "IN" | "OUT";
  occurredAt: Date;
  startedAt: Date | null;
  endedAt: Date | null;
  timeEntryId: string;
  source: ClockPayload["source"];
  note?: string | null;
  reason?: string | null;
  createdById?: string | null;
  supersedesId?: string | null;
  version?: number;
  db?: Db;
}) {
  const db: Db = input.db ?? prisma;
  const key = requireClockKey();
  const payload: ClockPayload = {
    userId: input.userId,
    locationId: input.locationId,
    deviceId: input.deviceId,
    kind: input.kind,
    occurredAt: input.occurredAt.toISOString(),
    startedAt: input.startedAt?.toISOString() ?? null,
    endedAt: input.endedAt?.toISOString() ?? null,
    note: input.note ?? null,
    source: input.source,
  };
  const sealed = encryptClockPayload(payload, key);
  if (input.supersedesId) {
    await db.clockEvent.update({ where: { id: input.supersedesId }, data: { isCurrent: false } });
  }
  return db.clockEvent.create({
    data: {
      companyId: input.companyId,
      locationId: input.locationId,
      userHmac: hmacIndex(key, input.userId),
      day: utcDate(zagrebDay(input.occurredAt)),
      kind: input.kind,
      version: input.version ?? 1,
      supersedesId: input.supersedesId ?? null,
      isCurrent: true,
      timeEntryId: input.timeEntryId,
      payloadCipher: sealed.cipher,
      payloadIv: sealed.iv,
      payloadTag: sealed.tag,
      reason: input.reason ?? null,
      createdByHmac: input.createdById ? hmacIndex(key, input.createdById) : null,
    },
  });
}

export async function punchClock(input: {
  companyId: string;
  locationId: string;
  deviceId: string | null;
  pin: string;
  ip: string;
  source: "KIOSK_PIN" | "PHONE_QR";
  qrToken?: string;
}) {
  assertKey();
  if (!/^\d{4,6}$/.test(input.pin)) throw new ClockKioskError("PIN mora imati 4 do 6 znamenki.");
  // A phone QR is spent before the PIN is checked, so each scanned code allows one attempt.
  if (input.source === "PHONE_QR") {
    if (!input.qrToken) throw new ClockKioskError("Nedostaje QR kod.");
    await consumeNonce(input.qrToken);
  }
  const ipHash = await assertPinRateLimit(input.ip);
  const companyKey = hashIp(`company:${input.companyId}`, resolveAuthSecret());
  if ((await countRecentFailures(companyKey, "CLOCK_PIN", CLOCK_PIN_IP_WINDOW_MS)) >= CLOCK_PIN_COMPANY_MAX) {
    throw new ClockKioskError("Previše pokušaja. Pričekajte 15 minuta.");
  }
  const user = await findUserByPin(input.companyId, input.pin);
  if (!user) {
    await recordPinFailure([ipHash, companyKey]);
    throw new ClockKioskError("PIN nije ispravan.");
  }
  await assertPinRateLimit(input.ip, user.id);
  await prisma.user.update({ where: { id: user.id }, data: { failedPinAttempts: 0, pinLockedUntil: null } });
  await recordAttempt({ ipHash, kind: "CLOCK_PIN", success: true, userId: user.id });

  const membership = await prisma.membership.findFirst({
    where: { companyId: input.companyId, userId: user.id, status: "ACTIVE" },
    include: { locations: true },
  });
  if (!membership) throw new ClockKioskError("Korisnik nije aktivan.");
  const assigned = new Set([membership.locationId, ...membership.locations.map((row) => row.locationId)].filter(Boolean) as string[]);
  if (assigned.size > 0 && !assigned.has(input.locationId) && membership.role === "EMPLOYEE") {
    throw new ClockKioskError("Niste dodijeljeni ovoj lokaciji.");
  }

  const now = new Date();
  // Lock per person so two quick taps cannot both read "no open entry" and both clock in.
  const kind = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.id}))`;
    const open = await tx.timeEntry.findFirst({
      where: { companyId: input.companyId, userId: user.id, kind: "CLOCK", endedAt: null },
    });
    const next = nextClockKind(Boolean(open));
    if (next === "IN") {
      const created = await tx.timeEntry.create({
        data: { companyId: input.companyId, locationId: input.locationId, userId: user.id, kind: "CLOCK", startedAt: now },
      });
      await writeClockEvent({
        db: tx,
        companyId: input.companyId,
        locationId: input.locationId,
        userId: user.id,
        deviceId: input.deviceId,
        kind: "IN",
        occurredAt: now,
        startedAt: now,
        endedAt: null,
        timeEntryId: created.id,
        source: input.source,
      });
    } else if (open) {
      await tx.timeEntry.update({ where: { id: open.id }, data: { endedAt: now } });
      await writeClockEvent({
        db: tx,
        companyId: input.companyId,
        locationId: input.locationId,
        userId: user.id,
        deviceId: input.deviceId,
        kind: "OUT",
        occurredAt: now,
        startedAt: open.startedAt,
        endedAt: now,
        timeEntryId: open.id,
        source: input.source,
      });
    }
    return next;
  });
  return { confirmation: clockConfirmation(kind, zagrebTime(now)), kind };
}

export async function punchFromKiosk(pin: string, ip: string) {
  const device = await readKioskDevice();
  if (!device) throw new ClockKioskError("Kiosk nije aktiviran.");
  return punchClock({
    companyId: device.companyId,
    locationId: device.locationId,
    deviceId: device.id,
    pin,
    ip,
    source: "KIOSK_PIN",
  });
}

export async function punchFromQr(qrToken: string, pin: string, ip: string) {
  assertKey();
  const ticket = verifyQrTicket(qrToken);
  if (!ticket) throw new ClockKioskError("QR kod je istekao. Skenirajte novi kod.");
  const device = await prisma.clockKioskDevice.findFirst({
    where: { id: ticket.deviceId, locationId: ticket.locationId, revokedAt: null },
  });
  if (!device) throw new ClockKioskError("Kiosk nije aktivan.");
  return punchClock({
    companyId: device.companyId,
    locationId: device.locationId,
    deviceId: device.id,
    pin,
    ip,
    source: "PHONE_QR",
    qrToken,
  });
}

export async function loadClockSetup(actor: CurrentUser) {
  const locations = await prisma.location.findMany({
    where: { companyId: actor.companyId, isActive: true, ...(actor.managesAllLocations ? {} : { id: { in: actor.locationIds } }) },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  let devices: { id: string; name: string; locationName: string; revokedAt: Date | null; lastSeenAt: Date | null }[] = [];
  let grants: { userId: string; fullName: string }[] = [];
  let people: { id: string; fullName: string }[] = [];
  try {
    const rows = await prisma.clockKioskDevice.findMany({
      where: { companyId: actor.companyId },
      include: { location: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });
    devices = rows.map((row) => ({
      id: row.id,
      name: row.name,
      locationName: row.location.name,
      revokedAt: row.revokedAt,
      lastSeenAt: row.lastSeenAt,
    }));
    const grantRows = await prisma.clockOverviewGrant.findMany({
      where: { companyId: actor.companyId },
      include: { user: { select: { fullName: true } } },
    });
    grants = grantRows.map((row) => ({ userId: row.userId, fullName: row.user.fullName }));
    const memberships = await prisma.membership.findMany({
      where: { companyId: actor.companyId, status: "ACTIVE" },
      include: { user: { select: { id: true, fullName: true } } },
    });
    people = memberships.map((row) => ({ id: row.user.id, fullName: row.user.fullName }));
  } catch (error) {
    if (!isMissingRelation(error)) throw error;
  }
  const privileged = canActivateKiosk(actor.role) || actor.role === "OWNER";
  return {
    locations,
    devices: privileged ? devices : [],
    grants: privileged ? grants : [],
    people: actor.role === "OWNER" ? people : [],
    canActivate: canActivateKiosk(actor.role),
    canGrant: canManageCompany(actor.role) || actor.role === "OWNER",
    overview: await hasClockOverview(actor),
    keyReady: Boolean(clockEncryptionKey()),
  };
}

export async function grantClockOverview(actor: CurrentUser, userId: string) {
  if (actor.role !== "OWNER") throw new ClockKioskError("Pregled dodjeljuje samo vlasnik.");
  const membership = await prisma.membership.findFirst({ where: { companyId: actor.companyId, userId, status: "ACTIVE" } });
  if (!membership) throw new ClockKioskError("Korisnik nije pronađen.");
  await prisma.clockOverviewGrant.upsert({
    where: { companyId_userId: { companyId: actor.companyId, userId } },
    create: { companyId: actor.companyId, userId, grantedById: actor.id },
    update: {},
  });
  await writeAudit(actor, "CLOCK_OVERVIEW_GRANT", "ClockOverviewGrant", userId, "Dodijeljen pregled prijava");
}

export async function revokeClockOverview(actor: CurrentUser, userId: string) {
  if (actor.role !== "OWNER") throw new ClockKioskError("Pregled ukida samo vlasnik.");
  await prisma.clockOverviewGrant.deleteMany({ where: { companyId: actor.companyId, userId } });
  await writeAudit(actor, "CLOCK_OVERVIEW_REVOKE", "ClockOverviewGrant", userId, "Ukinut pregled prijava");
}

export async function revokeKiosk(actor: CurrentUser, deviceId: string) {
  if (!canActivateKiosk(actor.role)) throw new ClockKioskError("Kiosk opozivaju vlasnik i voditelj.");
  await prisma.clockKioskDevice.updateMany({
    where: { id: deviceId, companyId: actor.companyId },
    data: { revokedAt: new Date() },
  });
  await writeAudit(actor, "KIOSK_REVOKE", "ClockKioskDevice", deviceId, "Opozvan kiosk");
}

export async function loadClockOverview(actor: CurrentUser, input: { date?: string; locationId?: string | null }) {
  await requireClockOverview(actor);
  assertKey();
  const key = requireClockKey();
  const requested = input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : zagrebDay(new Date());
  const range = zagrebDayRange(requested);
  if (!range) throw new ClockKioskError("Datum nije ispravan.");
  const day = requested;
  const locationId = input.locationId?.trim() || null;
  const events = await prisma.clockEvent.findMany({
    where: {
      companyId: actor.companyId,
      isCurrent: true,
      day: utcDate(day),
      ...(locationId ? { locationId } : {}),
    },
    include: { location: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  const users = await prisma.user.findMany({
    where: { memberships: { some: { companyId: actor.companyId } } },
    select: { id: true, fullName: true },
  });
  const byHmac = new Map(users.map((user) => [hmacIndex(key, user.id), user]));
  const shifts = await prisma.shift.findMany({
    where: {
      companyId: actor.companyId,
      startsAt: { gte: range.start, lt: range.end },
      ...(locationId ? { locationId } : {}),
    },
    select: { userId: true, startsAt: true, endsAt: true, kind: true },
  });
  const rows = events.map((event) => {
    const payload = decryptClockPayload({ cipher: event.payloadCipher, iv: event.payloadIv, tag: event.payloadTag }, key);
    const person = byHmac.get(event.userHmac);
    const shift = shifts.find((row) => row.userId === payload.userId && row.kind === "WORK");
    const lateMinutes = event.kind === "IN" && shift
      ? Math.max(0, Math.round((new Date(payload.occurredAt).getTime() - shift.startsAt.getTime()) / 60000))
      : 0;
    return {
      id: event.id,
      timeEntryId: event.timeEntryId,
      fullName: person?.fullName ?? "Nepoznato",
      userId: payload.userId,
      locationName: event.location.name,
      kind: event.kind,
      time: zagrebTime(new Date(payload.occurredAt)),
      startedAt: payload.startedAt,
      endedAt: payload.endedAt,
      lateMinutes,
      version: event.version,
      source: payload.source,
    };
  });
  const entries = await prisma.timeEntry.findMany({
    where: {
      companyId: actor.companyId,
      startedAt: { gte: range.start, lt: range.end },
      ...(locationId ? { locationId } : {}),
    },
    include: { user: { select: { fullName: true } } },
  });
  const hours = entries.map((entry) => {
    const end = entry.endedAt ?? new Date();
    const minutes = Math.max(0, Math.round((end.getTime() - entry.startedAt.getTime()) / 60000));
    return {
      id: entry.id,
      fullName: entry.user.fullName,
      userId: entry.userId,
      kind: entry.kind,
      start: zagrebTime(entry.startedAt),
      end: entry.endedAt ? zagrebTime(entry.endedAt) : "—",
      minutes,
      overtime: entry.kind === "OVERTIME",
    };
  });
  const weekFrom = utcDate(mondayOf(day));
  const warnings = await loadLabourWarnings(
    { ...actor, role: "MANAGER", managesAllLocations: true },
    weekFrom,
    utcDate(addIsoDays(mondayOf(day), 7)),
  );
  const locations = await prisma.location.findMany({
    where: { companyId: actor.companyId, isActive: true },
    select: { id: true, name: true },
  });
  const people = users.map((user) => ({ id: user.id, fullName: user.fullName }));
  return { day, locationId, locations, people, rows, hours, warnings };
}

export async function correctClockEvent(actor: CurrentUser, input: { eventId: string; startedAt: string; endedAt?: string | null; reason: string }) {
  await requireClockOverview(actor);
  assertKey();
  if (input.reason.trim().length < 3) throw new ClockKioskError("Upišite razlog ispravka.");
  const event = await prisma.clockEvent.findFirst({ where: { id: input.eventId, companyId: actor.companyId, isCurrent: true } });
  if (!event) throw new ClockKioskError("Zapis nije pronađen.");
  const key = requireClockKey();
  const payload = decryptClockPayload({ cipher: event.payloadCipher, iv: event.payloadIv, tag: event.payloadTag }, key);
  const startedAt = parseZagrebInput(input.startedAt);
  const endedAt = input.endedAt ? parseZagrebInput(input.endedAt) : null;
  if (!startedAt) throw new ClockKioskError("Vrijeme nije ispravno.");
  if (input.endedAt && !endedAt) throw new ClockKioskError("Vrijeme odjave nije ispravno.");
  if (endedAt && endedAt.getTime() <= startedAt.getTime()) throw new ClockKioskError("Odjava mora biti nakon prijave.");
  if (event.timeEntryId) {
    await prisma.timeEntry.update({
      where: { id: event.timeEntryId },
      data: { startedAt, endedAt },
    });
  }
  await writeClockEvent({
    companyId: actor.companyId,
    locationId: event.locationId,
    userId: payload.userId,
    deviceId: payload.deviceId,
    kind: event.kind,
    occurredAt: event.kind === "OUT" && endedAt ? endedAt : startedAt,
    startedAt,
    endedAt,
    timeEntryId: event.timeEntryId ?? "",
    source: "CORRECTION",
    note: payload.note,
    reason: input.reason.trim(),
    createdById: actor.id,
    supersedesId: event.id,
    version: event.version + 1,
  });
  await writeAudit(actor, "CLOCK_CORRECTION", "ClockEvent", event.id, `Ispravak prijave: ${input.reason.trim()}`);
}

export async function buildClockMonthPdf(actor: CurrentUser, userId: string, year: number, month: number) {
  await requireClockOverview(actor);
  assertKey();
  const { PDFDocument, StandardFonts, rgb } = await import("@cantoo/pdf-lib");
  const user = await prisma.user.findFirst({
    where: { id: userId, memberships: { some: { companyId: actor.companyId } } },
    select: { fullName: true },
  });
  if (!user) throw new ClockKioskError("Zaposlenik nije pronađen.");
  const from = zagrebLocalToDate(`${year}-${String(month).padStart(2, "0")}-01`, "00:00");
  const nextMonth = zagrebLocalToDate(
    month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`,
    "00:00",
  );
  if (!from || !nextMonth) throw new ClockKioskError("Mjesec nije ispravan.");
  const entries = await prisma.timeEntry.findMany({
    where: {
      companyId: actor.companyId,
      userId,
      startedAt: { gte: from, lt: nextMonth },
    },
    orderBy: { startedAt: "asc" },
  });
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([595, 842]);
  let y = 800;
  const ascii = (text: string) => text
    .replaceAll("č", "c").replaceAll("ć", "c").replaceAll("š", "s").replaceAll("ž", "z").replaceAll("đ", "d")
    .replaceAll("Č", "C").replaceAll("Ć", "C").replaceAll("Š", "S").replaceAll("Ž", "Z").replaceAll("Đ", "D");
  const write = (text: string, size = 10, useBold = false) => {
    if (y < 56) {
      page = pdf.addPage([595, 842]);
      y = 800;
    }
    page.drawText(ascii(text).slice(0, 110), { x: 40, y, size, font: useBold ? bold : font, color: rgb(0.15, 0.13, 0.38) });
    y -= size + 6;
  };
  write("Evidencija radnog vremena · Pravilnik NN 55/24 · GDPR cl. 15", 11, true);
  write(`${user.fullName} · ${String(month).padStart(2, "0")}.${year}.`, 14, true);
  write("Izvoz radi voditelj na zahtjev radnika. Nema biometrije ni GPS-a.");
  let total = 0;
  for (const entry of entries) {
    const end = entry.endedAt;
    const minutes = end ? Math.max(0, Math.round((end.getTime() - entry.startedAt.getTime()) / 60000)) : 0;
    total += minutes;
    write(`${zagrebDay(entry.startedAt)}  ${zagrebTime(entry.startedAt)} – ${end ? zagrebTime(end) : "otvoreno"}  ${entry.kind}  ${minutes} min`, 9);
  }
  write(`Ukupno minuta: ${total}`, 11, true);
  const body = `${user.fullName}|${year}-${month}|${entries.map((row) => row.id).join(",")}|${total}`;
  const hash = pdfFooterHash(body);
  write(`Potpis/sazetak: ${hash}`, 8);
  write(`Izvezao: ${actor.fullName} · ${new Date().toISOString()}`, 8);
  return { bytes: Buffer.from(await pdf.save()), fileName: `evidencija-${user.fullName.replace(/\s+/g, "-")}-${year}-${String(month).padStart(2, "0")}.pdf`, hash };
}

export { canManageEmployees };
