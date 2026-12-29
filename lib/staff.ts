import "server-only";
import bcrypt from "bcryptjs";
import type { ContractType, MembershipStatus, Prisma, UserRole } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth";
import { parseDateOnly, type EmployeeInput } from "@/lib/employee-input";
import { normalizeOib } from "@/lib/oib";
import { normalizeAccent, normalizeLogoKey } from "@/lib/brand";
import {
  actorMembershipScope,
  assignedLocationIds,
  assignedLocations,
  locationNamesLabel,
  mergeScopedLocationIds,
  overlapsLocations,
  primaryLocationId,
  resolveLocationIds,
  type AssignedLocation,
} from "@/lib/membership-locations";
import { eurosToCents } from "@/lib/money";
import { canAssignRole, canEditMember, canManageCompany, canManageEmployees, canSeeSalary } from "@/lib/permissions";
import { loadDateOfBirth, saveDateOfBirth } from "@/lib/phase2";
import { prisma } from "@/lib/prisma";
import { ROLE_LABELS } from "@/lib/roles";

export class StaffError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StaffError";
  }
}

function assertStaff(actor: CurrentUser) {
  if (!canManageEmployees(actor.role)) throw new StaffError("Nemate ovlast za zaposlenike.");
}

function locationScope(actor: CurrentUser): Prisma.MembershipWhereInput {
  return actorMembershipScope(actor);
}

const membershipLocationSelect = {
  locationId: true,
  location: { select: { id: true, name: true } },
  locations: { select: { locationId: true, location: { select: { id: true, name: true } } } },
} satisfies Prisma.MembershipSelect;

function membershipAssignedLocations(membership: {
  locationId: string | null;
  location: { id: string; name: string } | null;
  locations: { locationId: string; location: { id: string; name: string } }[];
}): AssignedLocation[] {
  const resolved = assignedLocations(membership, membership.location?.name ?? "Bez lokacije");
  if (resolved.length === 1 && resolved[0]?.name === "Bez lokacije" && membership.location?.name) {
    return [{ id: resolved[0].id, name: membership.location.name }];
  }
  return resolved.map((item) => {
    if (item.name !== "Bez lokacije") return item;
    const named = membership.locations.find((row) => row.locationId === item.id)?.location.name ?? membership.location?.name;
    return { id: item.id, name: named ?? item.name };
  });
}

async function assertLocations(actor: CurrentUser, locationIds: string[], allowInactiveIds: string[] = []) {
  if (locationIds.length === 0) throw new StaffError("Odaberite barem jednu lokaciju.");
  const locations = await prisma.location.findMany({
    where: { id: { in: locationIds }, companyId: actor.companyId },
    select: { id: true, name: true, isActive: true },
  });
  const byId = new Map(locations.map((location) => [location.id, location]));
  const resolved = locationIds.map((id) => {
    const location = byId.get(id);
    if (!location || (!location.isActive && !allowInactiveIds.includes(location.id))) {
      throw new StaffError("Lokacija nije dostupna.");
    }
    if (!actor.managesAllLocations && !actor.locationIds.includes(location.id) && !allowInactiveIds.includes(location.id)) {
      throw new StaffError("Lokacija nije u vašem opsegu.");
    }
    return location;
  });
  return resolved;
}

async function syncMembershipLocations(
  tx: Prisma.TransactionClient,
  membershipId: string,
  locationIds: string[],
) {
  await tx.membershipLocation.deleteMany({
    where: { membershipId, locationId: { notIn: locationIds } },
  });
  if (locationIds.length > 0) {
    await tx.membershipLocation.createMany({
      data: locationIds.map((locationId) => ({ membershipId, locationId })),
      skipDuplicates: true,
    });
  }
}

async function otherActiveOwners(companyId: string, userId: string) {
  return prisma.membership.count({
    where: { companyId, role: "OWNER", status: "ACTIVE", userId: { not: userId } },
  });
}

export async function listEmployees(actor: CurrentUser, archived: boolean) {
  assertStaff(actor);
  const employees = await prisma.user.findMany({
    where: {
      memberships: {
        some: {
          companyId: actor.companyId,
          status: archived ? "ARCHIVED" : { in: ["ACTIVE", "INVITED", "SUSPENDED"] },
          ...locationScope(actor),
        },
      },
    },
    select: {
      id: true,
      fullName: true,
      phone: true,
      jobTitle: true,
      oib: true,
      memberships: {
        where: { companyId: actor.companyId },
        select: {
          role: true,
          status: true,
          ...membershipLocationSelect,
        },
      },
    },
    orderBy: { fullName: "asc" },
  });
  return employees.flatMap((employee) => {
    const membership = employee.memberships[0];
    if (!membership) return [];
    const locations = membershipAssignedLocations(membership);
    return [
      {
        id: employee.id,
        fullName: employee.fullName,
        phone: employee.phone,
        jobTitle: employee.jobTitle,
        oib: employee.oib ?? "",
        role: membership.role,
        status: membership.status,
        locationId: primaryLocationId(assignedLocationIds(membership)) ?? "",
        locationIds: assignedLocationIds(membership),
        locations,
        locationName: locationNamesLabel(locations),
      },
    ];
  });
}

export async function listAssignableLocations(actor: CurrentUser) {
  assertStaff(actor);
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

export async function getEmployee(actor: CurrentUser, userId: string) {
  assertStaff(actor);
  const employee = await prisma.user.findFirst({
    where: {
      id: userId,
      memberships: { some: { companyId: actor.companyId, ...locationScope(actor) } },
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      jobTitle: true,
      contractType: true,
      salaryCents: true,
      startedOn: true,
      endedOn: true,
      oib: true,
      memberships: {
        where: { companyId: actor.companyId },
        select: { role: true, status: true, ...membershipLocationSelect },
        orderBy: { updatedAt: "desc" },
      },
      employmentEvents: {
        where: { companyId: actor.companyId },
        select: { id: true, summary: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 20,
      },
    },
  });
  if (!employee || employee.memberships.length === 0) return null;
  const membership =
    employee.memberships.find((item) => actor.managesAllLocations || overlapsLocations(item, actor.locationIds)) ??
    null;
  if (!membership || !canEditMember(actor.role, membership.role)) return null;
  const locations = membershipAssignedLocations(membership);
  const locationIds = assignedLocationIds(membership);
  return {
    id: employee.id,
    fullName: employee.fullName,
    email: employee.email ?? "",
    phone: employee.phone ?? "",
    jobTitle: employee.jobTitle ?? "",
    oib: employee.oib ?? "",
    dateOfBirth: await loadDateOfBirth(actor.companyId, employee.id),
    contractType: employee.contractType ?? "",
    salaryCents: canSeeSalary(actor.role) ? employee.salaryCents : null,
    startedOn: employee.startedOn,
    endedOn: employee.endedOn,
    role: membership.role,
    status: (membership.status === "SUSPENDED" || membership.status === "ARCHIVED"
      ? membership.status
      : "ACTIVE") as "ACTIVE" | "SUSPENDED" | "ARCHIVED",
    locationId: primaryLocationId(locationIds) ?? "",
    locationIds,
    locations,
    events: employee.employmentEvents,
  };
}

export async function recentAudit(actor: CurrentUser) {
  if (!canManageCompany(actor.role)) return [];
  return prisma.auditLog.findMany({
    where: { companyId: actor.companyId },
    select: { id: true, summary: true, createdAt: true, actor: { select: { fullName: true } } },
    orderBy: { createdAt: "desc" },
    take: 12,
  });
}

function dateOrNull(value: string) {
  return parseDateOnly(value);
}

export async function saveEmployee(actor: CurrentUser, userId: string | null, input: EmployeeInput) {
  assertStaff(actor);
  if (!canAssignRole(actor.role, input.role)) throw new StaffError("Ne možete dodijeliti tu ulogu.");
  const startedOn = dateOrNull(input.startedOn);
  const endedOn = dateOrNull(input.endedOn);
  if (startedOn && endedOn && endedOn < startedOn) throw new StaffError("Datum završetka je prije početka.");
  let salaryCents: number | null | undefined;
  if (canSeeSalary(actor.role)) {
    try {
      salaryCents = eurosToCents(input.salary);
    } catch (error) {
      throw new StaffError(error instanceof Error ? error.message : "Plaća nije ispravna.");
    }
  }

  const existing = userId
    ? await prisma.user.findFirst({
        where: { id: userId, memberships: { some: { companyId: actor.companyId } } },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          jobTitle: true,
          contractType: true,
          salaryCents: true,
          startedOn: true,
          endedOn: true,
          oib: true,
          memberships: {
            where: { companyId: actor.companyId },
            select: { id: true, role: true, status: true, ...membershipLocationSelect },
          },
        },
      })
    : null;
  if (userId && !existing) throw new StaffError("Zaposlenik nije pronađen.");
  const membership = existing?.memberships.find(
    (item) => actor.managesAllLocations || overlapsLocations(item, actor.locationIds),
  );
  if (existing && (!membership || !canEditMember(actor.role, membership.role))) {
    throw new StaffError("Nemate ovlast za ovog zaposlenika.");
  }
  if (!existing && !input.pin) throw new StaffError("PIN mora imati 4 do 6 znamenki.");

  const requestedIds = resolveLocationIds(input);
  const existingIds = membership ? assignedLocationIds(membership) : [];
  const nextLocationIds = mergeScopedLocationIds(requestedIds, existingIds, actor);
  const locations = await assertLocations(actor, nextLocationIds, existingIds);
  const locationId = primaryLocationId(nextLocationIds);
  if (!locationId) throw new StaffError("Odaberite barem jednu lokaciju.");
  const locationLabel = locationNamesLabel(
    nextLocationIds.map((id) => ({ id, name: locations.find((location) => location.id === id)?.name ?? id })),
  );
  const nextStatus = input.status;
  if (membership?.role === "OWNER" && (input.role !== "OWNER" || nextStatus !== "ACTIVE")) {
    if ((await otherActiveOwners(actor.companyId, existing!.id)) === 0) {
      throw new StaffError("Tvrtka mora imati barem jednog aktivnog vlasnika.");
    }
  }

  const pinHash = input.pin ? await bcrypt.hash(input.pin, 12) : undefined;
  const dateOfBirth = input.dateOfBirth || null;
  const data = {
    fullName: input.fullName,
    email: input.email || null,
    phone: input.phone || null,
    jobTitle: input.jobTitle || null,
    contractType: (input.contractType || null) as ContractType | null,
    startedOn,
    endedOn: nextStatus === "ARCHIVED" && !endedOn ? new Date() : endedOn,
    oib: normalizeOib(input.oib ?? "") || null,
    ...(salaryCents !== undefined ? { salaryCents } : {}),
    ...(pinHash ? { pinHash, failedPinAttempts: 0, pinLockedUntil: null } : {}),
  };

  try {
    const saved = await prisma.$transaction(async (tx) => {
      const user = existing
        ? await tx.user.update({ where: { id: existing.id }, data })
        : await tx.user.create({
            data: {
              ...data,
              pinHash: pinHash!,
              preferredLocale: "hr",
              memberships: {
                create: {
                  companyId: actor.companyId,
                  locationId,
                  role: input.role,
                  status: nextStatus,
                  locations: { create: nextLocationIds.map((id) => ({ locationId: id })) },
                },
              },
            },
          });
      if (existing && membership) {
        await tx.membership.update({
          where: { id: membership.id },
          data: { locationId, role: input.role as UserRole, status: nextStatus },
        });
        await syncMembershipLocations(tx, membership.id, nextLocationIds);
        if (nextStatus !== "ACTIVE" || pinHash) {
          await tx.session.deleteMany({ where: { userId: existing.id } });
        }
      }
      const summary = existing
        ? changeSummary(existing, membership!, input, existingIds, nextLocationIds, locationLabel, Boolean(pinHash), salaryCents, nextStatus)
        : "Zaposlenik je dodan.";
      await tx.employmentEvent.create({
        data: { companyId: actor.companyId, userId: user.id, actorId: actor.id, summary },
      });
      await tx.auditLog.create({
        data: {
          companyId: actor.companyId,
          actorId: actor.id,
          action: existing ? "EMPLOYEE_UPDATE" : "EMPLOYEE_CREATE",
          entityType: "User",
          entityId: user.id,
          summary,
        },
      });
      return user.id;
    });
    await saveDateOfBirth(actor, saved, dateOfBirth);
    return saved;
  } catch (error) {
    if (error instanceof StaffError) throw error;
    if (isUnique(error)) throw new StaffError("E-mail je već u upotrebi ili je zaposlenik već na toj lokaciji.");
    throw error;
  }
}

function changeSummary(
  existing: {
    fullName: string;
    email: string | null;
    phone: string | null;
    jobTitle: string | null;
    contractType: ContractType | null;
    salaryCents: number | null;
    oib: string | null;
  },
  membership: { role: UserRole; status: MembershipStatus; locationId: string | null },
  input: EmployeeInput,
  previousLocationIds: string[],
  nextLocationIds: string[],
  locationName: string,
  pinChanged: boolean,
  salaryCents: number | null | undefined,
  nextStatus: MembershipStatus,
) {
  const parts: string[] = [];
  if (existing.fullName !== input.fullName) parts.push("ime");
  if ((existing.email ?? "") !== input.email) parts.push("e-mail");
  if ((existing.phone ?? "") !== input.phone) parts.push("telefon");
  if ((existing.jobTitle ?? "") !== input.jobTitle) parts.push("radno mjesto");
  if ((existing.oib ?? "") !== normalizeOib(input.oib ?? "")) parts.push("OIB");
  if ((existing.contractType ?? "") !== input.contractType) parts.push("ugovor");
  if (membership.role !== input.role) parts.push(`uloga (${ROLE_LABELS[input.role]})`);
  if (previousLocationIds.join(",") !== nextLocationIds.join(",")) parts.push(`lokacije (${locationName})`);
  if (membership.status !== nextStatus) parts.push("radni status");
  if (pinChanged) parts.push("PIN");
  if (salaryCents !== undefined && existing.salaryCents !== salaryCents) parts.push("plaća");
  return parts.length > 0 ? `Ažurirano: ${parts.join(", ")}.` : "Podaci su spremljeni bez izmjena.";
}

function isUnique(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "P2002";
}

export async function listLocations(actor: CurrentUser) {
  return prisma.location.findMany({
    where: {
      companyId: actor.companyId,
      ...(actor.managesAllLocations ? {} : { id: { in: actor.locationIds } }),
    },
    orderBy: { name: "asc" },
  });
}

export async function saveLocation(
  actor: CurrentUser,
  input: { id?: string; name: string; address: string; isActive: boolean; logoKey: string; accentColor: string },
) {
  if (!canManageCompany(actor.role)) throw new StaffError("Nemate ovlast za lokacije.");
  const name = input.name.trim();
  if (name.length < 2 || name.length > 100) throw new StaffError("Naziv lokacije mora imati 2 do 100 znakova.");
  const address = input.address.trim();
  if (address.length > 200) throw new StaffError("Adresa je predugačka.");
  const logoKey = input.logoKey.trim() ? normalizeLogoKey(input.logoKey) : null;
  if (input.logoKey.trim() && !logoKey) throw new StaffError("Odabrani logotip nije u ponudi.");
  const accentColor = normalizeAccent(input.accentColor);
  if (input.accentColor.trim() && !accentColor) throw new StaffError("Boja mora biti u obliku #RRGGBB.");
  try {
    const current = input.id
      ? await prisma.location.findFirst({ where: { id: input.id, companyId: actor.companyId }, select: { id: true } })
      : null;
    if (input.id && !current) throw new StaffError("Lokacija nije pronađena.");
    const location = current
      ? await prisma.location.update({
          where: { id: current.id },
          data: { name, address: address || null, isActive: input.isActive, logoKey, accentColor },
        })
      : await prisma.location.create({
          data: { companyId: actor.companyId, name, address: address || null, isActive: true, logoKey, accentColor },
        });
    await prisma.auditLog.create({
      data: {
        companyId: actor.companyId,
        actorId: actor.id,
        action: input.id ? "LOCATION_UPDATE" : "LOCATION_CREATE",
        entityType: "Location",
        entityId: location.id,
        summary: input.id ? `Lokacija „${name}” je ažurirana.` : `Lokacija „${name}” je dodana.`,
      },
    });
  } catch (error) {
    if (isUnique(error)) throw new StaffError("Lokacija s tim nazivom već postoji.");
    throw error;
  }
}

export async function saveCompanyName(actor: CurrentUser, name: string) {
  if (!canManageCompany(actor.role)) throw new StaffError("Nemate ovlast za podatke tvrtke.");
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 100) throw new StaffError("Naziv tvrtke mora imati 2 do 100 znakova.");
  await prisma.company.update({ where: { id: actor.companyId }, data: { name: trimmed } });
  await prisma.auditLog.create({
    data: {
      companyId: actor.companyId,
      actorId: actor.id,
      action: "COMPANY_UPDATE",
      entityType: "Company",
      entityId: actor.companyId,
      summary: `Naziv tvrtke je promijenjen u „${trimmed}”.`,
    },
  });
}
