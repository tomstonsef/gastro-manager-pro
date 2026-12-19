import "server-only";
import { Prisma } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { isMissingRelation } from "@/lib/errors";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageWolt } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import {
  brandSlug,
  isCommissionOverride,
  moneyString,
  monthBounds,
  settleEntry,
  summarizeWolt,
  utcDate,
  utcRange,
  zapBrandRecords,
  type BrandDraft,
  type EntryDraft,
  type EntryPatch,
  type WoltBrandView,
  type WoltEntryView,
  type WoltSummary,
} from "@/lib/wolt-rules";

export class WoltError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WoltError";
  }
}

export function woltStatus(error: WoltError): number {
  if (error.message.includes("nije pronađ")) return 404;
  if (error.message.includes("ovlast") || error.message.includes("opsegu")) return 403;
  if (error.message.includes("već postoje") || error.message.includes("već postoji")) return 409;
  return 400;
}

function assertReader(actor: CurrentUser) {
  if (!canManageWolt(actor.role)) throw new WoltError("Nemate ovlast za Wolt financije.");
}

function assertWriter(actor: CurrentUser) {
  if (!canManageWolt(actor.role)) throw new WoltError("Nemate ovlast za izmjenu Wolt modula.");
}

function inScope(actor: CurrentUser, locationId: string | null) {
  if (!locationId || (!actor.managesAllLocations && !actor.locationIds.includes(locationId))) {
    throw new WoltError("Lokacija nije u vašem opsegu.");
  }
}

function brandScope(actor: CurrentUser, locationId?: string) {
  if (actor.managesAllLocations) return locationId ? { locationId } : {};
  const ids = actor.locationIds.length ? actor.locationIds : ["___none___"];
  if (!locationId) return { locationId: { in: ids } };
  return { locationId: ids.includes(locationId) ? locationId : "___none___" };
}

function entryScope(actor: CurrentUser) {
  if (actor.managesAllLocations) return {};
  const ids = actor.locationIds.length ? actor.locationIds : ["___none___"];
  return {
    OR: [{ locationId: { in: ids } }, { locationId: null, brand: { locationId: { in: ids } } }],
  };
}

function decimal(value: Prisma.Decimal | number | string): number {
  return Number(value);
}

function rethrowKnown(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new WoltError("Brend s tom oznakom već postoji.");
  }
  throw error;
}

async function ownLocation(actor: CurrentUser, locationId: string) {
  const location = await prisma.location.findFirst({
    where: { id: locationId, companyId: actor.companyId },
    select: { id: true, name: true },
  });
  if (!location) throw new WoltError("Lokacija nije pronađena.");
  inScope(actor, location.id);
  return location;
}

async function ownBrand(actor: CurrentUser, brandId: string) {
  const brand = await prisma.woltBrand.findFirst({
    where: { id: brandId, companyId: actor.companyId },
    include: { location: { select: { id: true, name: true } } },
  });
  if (!brand) throw new WoltError("Brend nije pronađen.");
  inScope(actor, brand.locationId);
  return brand;
}

export async function woltHomeSummary(actor: CurrentUser): Promise<{ ready: true; grossSales: number; ordersCount: number; netPayout: number; brands: number } | { ready: false }> {
  if (!canManageWolt(actor.role)) return { ready: false };
  try {
    const today = zagrebDay(new Date());
    const range = utcRange(monthBounds(today).from, monthBounds(today).to);
    const [entries, brands] = await Promise.all([
      prisma.woltEntry.findMany({
        where: { companyId: actor.companyId, entryDate: { gte: range.start, lt: range.end }, ...entryScope(actor) },
        select: { ordersCount: true, grossSales: true, commissionAmount: true, promoFee: true, netPayout: true },
      }),
      prisma.woltBrand.count({ where: { companyId: actor.companyId, isActive: true, ...brandScope(actor) } }),
    ]);
    const summary = summarizeWolt(entries.map((entry) => ({
      ordersCount: entry.ordersCount,
      grossSales: decimal(entry.grossSales),
      commissionAmount: decimal(entry.commissionAmount),
      promoFee: decimal(entry.promoFee),
      netPayout: decimal(entry.netPayout),
    })));
    return { ready: true, grossSales: summary.grossSales, ordersCount: summary.ordersCount, netPayout: summary.netPayout, brands };
  } catch (error) {
    if (isMissingRelation(error)) return { ready: false };
    throw error;
  }
}

export async function loadWolt(actor: CurrentUser, filter: { from: string; to: string; brandId?: string; locationId?: string }) {
  assertReader(actor);
  const range = utcRange(filter.from, filter.to);
  const locationFilter = filter.locationId ? { locationId: filter.locationId } : {};
  const [brandRows, entryRows, companyBrandCount] = await Promise.all([
    prisma.woltBrand.findMany({
      where: { companyId: actor.companyId, ...brandScope(actor, filter.locationId) },
      include: { location: { select: { id: true, name: true } } },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    }),
    prisma.woltEntry.findMany({
      where: {
        companyId: actor.companyId,
        entryDate: { gte: range.start, lt: range.end },
        ...entryScope(actor),
        ...locationFilter,
      },
      include: { brand: { select: { name: true } }, location: { select: { name: true } } },
      orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }],
    }),
    prisma.woltBrand.count({ where: { companyId: actor.companyId } }),
  ]);
  const mappedEntries = entryRows.map(mapEntry);
  const visible = filter.brandId ? mappedEntries.filter((entry) => entry.brandId === filter.brandId) : mappedEntries;
  const byBrand = new Map<string, WoltSummary>();
  for (const brand of brandRows) {
    byBrand.set(brand.id, summarizeWolt(mappedEntries.filter((entry) => entry.brandId === brand.id)));
  }
  const brands: WoltBrandView[] = brandRows.map((brand) => {
    const period = byBrand.get(brand.id) ?? summarizeWolt([]);
    return {
      id: brand.id,
      name: brand.name,
      slug: brand.slug,
      logoKey: brand.logoKey,
      accentColor: brand.accentColor,
      woltVenueId: brand.woltVenueId,
      woltUrl: brand.woltUrl,
      commissionRate: decimal(brand.commissionRate),
      isActive: brand.isActive,
      notes: brand.notes,
      locationId: brand.locationId,
      locationName: brand.location.name,
      grossSales: period.grossSales,
      ordersCount: period.ordersCount,
      fees: period.fees,
      netPayout: period.netPayout,
    };
  });
  return { brands, entries: visible, summary: summarizeWolt(visible), companyBrandCount };
}

function mapEntry(row: {
  id: string;
  brandId: string;
  locationId: string | null;
  entryDate: Date;
  ordersCount: number;
  grossSales: Prisma.Decimal;
  commissionRate: Prisma.Decimal;
  commissionAmount: Prisma.Decimal;
  promoFee: Prisma.Decimal;
  netPayout: Prisma.Decimal;
  payoutStatus: "PENDING" | "PAID";
  note: string | null;
  brand: { name: string };
  location: { name: string } | null;
}): WoltEntryView {
  const grossSales = decimal(row.grossSales);
  const commissionRate = decimal(row.commissionRate);
  const commissionAmount = decimal(row.commissionAmount);
  return {
    id: row.id,
    brandId: row.brandId,
    brandName: row.brand.name,
    locationId: row.locationId,
    locationName: row.location?.name ?? null,
    entryDate: row.entryDate.toISOString().slice(0, 10),
    ordersCount: row.ordersCount,
    grossSales,
    commissionRate,
    commissionAmount,
    promoFee: decimal(row.promoFee),
    netPayout: decimal(row.netPayout),
    payoutStatus: row.payoutStatus,
    note: row.note,
    commissionOverridden: isCommissionOverride(grossSales, commissionRate, commissionAmount),
  };
}

export async function createWoltBrand(actor: CurrentUser, input: BrandDraft) {
  assertWriter(actor);
  await ownLocation(actor, input.locationId);
  const slug = brandSlug(input.name);
  if (!slug) throw new WoltError("Naziv brenda mora imati 2 do 80 znakova.");
  try {
    const created = await prisma.woltBrand.create({
      data: {
        companyId: actor.companyId,
        locationId: input.locationId,
        name: input.name,
        slug,
        logoKey: input.logoKey,
        accentColor: input.accentColor,
        woltVenueId: input.woltVenueId,
        woltUrl: input.woltUrl,
        commissionRate: moneyString(input.commissionRate),
        isActive: input.isActive,
        notes: input.notes,
      },
      select: { id: true },
    });
    await writeAudit(actor, "WOLT_BRAND_CREATE", "WoltBrand", created.id, `Wolt brend „${input.name}” je dodan.`);
    return created.id;
  } catch (error) {
    rethrowKnown(error);
  }
}

export async function setupZapWoltBrands(actor: CurrentUser, locationId: string) {
  assertWriter(actor);
  const location = await ownLocation(actor, locationId);
  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.woltBrand.count({ where: { companyId: actor.companyId } });
      if (existing > 0) throw new WoltError("Wolt brendovi već postoje. Brzo postavljanje je dostupno samo dok nema nijednog brenda.");
      for (const preset of zapBrandRecords(location.id)) {
        await tx.woltBrand.create({
          data: {
            companyId: actor.companyId,
            locationId: preset.locationId,
            name: preset.name,
            slug: preset.slug,
            logoKey: preset.logoKey,
            accentColor: preset.accentColor,
            commissionRate: moneyString(preset.commissionRate),
            isActive: true,
          },
        });
      }
    });
    await writeAudit(actor, "WOLT_BRAND_SETUP", "WoltBrand", location.id, "ZAP Wolt brendovi su postavljeni.");
  } catch (error) {
    if (error instanceof WoltError) throw error;
    rethrowKnown(error);
  }
}

export async function updateWoltBrand(actor: CurrentUser, id: string, patch: Partial<BrandDraft>) {
  assertWriter(actor);
  const current = await ownBrand(actor, id);
  if (patch.locationId) await ownLocation(actor, patch.locationId);
  const name = patch.name ?? current.name;
  try {
    await prisma.woltBrand.update({
      where: { id: current.id },
      data: {
        name,
        locationId: patch.locationId ?? current.locationId,
        logoKey: patch.logoKey === undefined ? current.logoKey : patch.logoKey,
        accentColor: patch.accentColor === undefined ? current.accentColor : patch.accentColor,
        woltVenueId: patch.woltVenueId === undefined ? current.woltVenueId : patch.woltVenueId,
        woltUrl: patch.woltUrl === undefined ? current.woltUrl : patch.woltUrl,
        commissionRate: moneyString(patch.commissionRate ?? decimal(current.commissionRate)),
        isActive: patch.isActive ?? current.isActive,
        notes: patch.notes === undefined ? current.notes : patch.notes,
      },
    });
    await writeAudit(actor, "WOLT_BRAND_UPDATE", "WoltBrand", current.id, `Wolt brend „${name}” je ažuriran.`);
  } catch (error) {
    rethrowKnown(error);
  }
}

export async function deleteWoltBrand(actor: CurrentUser, id: string) {
  assertWriter(actor);
  const current = await ownBrand(actor, id);
  await prisma.woltBrand.delete({ where: { id: current.id } });
  await writeAudit(actor, "WOLT_BRAND_DELETE", "WoltBrand", current.id, `Wolt brend „${current.name}” je obrisan.`);
}

export async function createWoltEntry(actor: CurrentUser, input: EntryDraft) {
  assertWriter(actor);
  const brand = await ownBrand(actor, input.brandId);
  const settled = settleEntry(input);
  const created = await prisma.woltEntry.create({
    data: {
      companyId: actor.companyId,
      brandId: brand.id,
      locationId: brand.locationId,
      entryDate: utcDate(input.entryDate),
      ordersCount: input.ordersCount,
      grossSales: moneyString(input.grossSales),
      commissionRate: moneyString(input.commissionRate),
      commissionAmount: moneyString(settled.commissionAmount),
      promoFee: moneyString(input.promoFee),
      netPayout: moneyString(settled.netPayout),
      payoutStatus: input.payoutStatus,
      note: input.note,
      createdById: actor.id,
    },
    select: { id: true },
  });
  await writeAudit(actor, "WOLT_ENTRY_CREATE", "WoltEntry", created.id, `Wolt unos za ${input.entryDate} je dodan.`);
  return created.id;
}

export async function updateWoltEntry(actor: CurrentUser, id: string, patch: EntryPatch) {
  assertWriter(actor);
  const current = await prisma.woltEntry.findFirst({
    where: { id, companyId: actor.companyId },
    include: { brand: { select: { id: true, locationId: true } } },
  });
  if (!current) throw new WoltError("Unos nije pronađen.");
  inScope(actor, current.locationId ?? current.brand.locationId);
  const brand = patch.brandId ? await ownBrand(actor, patch.brandId) : current.brand;
  const grossSales = patch.grossSales ?? decimal(current.grossSales);
  const commissionRate = patch.commissionRate ?? decimal(current.commissionRate);
  const promoFee = patch.promoFee ?? decimal(current.promoFee);
  const previousCommission = decimal(current.commissionAmount);
  let commissionAmount: number;
  if (patch.commissionAmount === null) {
    commissionAmount = settleEntry({ grossSales, commissionRate, promoFee }).commissionAmount;
  } else if (patch.commissionAmount !== undefined) {
    commissionAmount = patch.commissionAmount;
  } else if (patch.grossSales !== undefined || patch.commissionRate !== undefined) {
    const overridden = isCommissionOverride(decimal(current.grossSales), decimal(current.commissionRate), previousCommission);
    commissionAmount = overridden ? previousCommission : settleEntry({ grossSales, commissionRate, promoFee }).commissionAmount;
  } else {
    commissionAmount = previousCommission;
  }
  const settled = settleEntry({ grossSales, commissionRate, commissionAmount, promoFee });
  await prisma.woltEntry.update({
    where: { id: current.id },
    data: {
      brandId: brand.id,
      locationId: patch.brandId ? brand.locationId : current.locationId,
      entryDate: patch.entryDate ? utcDate(patch.entryDate) : current.entryDate,
      ordersCount: patch.ordersCount ?? current.ordersCount,
      grossSales: moneyString(grossSales),
      commissionRate: moneyString(commissionRate),
      commissionAmount: moneyString(settled.commissionAmount),
      promoFee: moneyString(promoFee),
      netPayout: moneyString(settled.netPayout),
      payoutStatus: patch.payoutStatus ?? current.payoutStatus,
      note: patch.note === undefined ? current.note : patch.note,
    },
  });
  await writeAudit(actor, "WOLT_ENTRY_UPDATE", "WoltEntry", current.id, "Wolt unos je ažuriran.");
}

export async function deleteWoltEntry(actor: CurrentUser, id: string) {
  assertWriter(actor);
  const current = await prisma.woltEntry.findFirst({
    where: { id, companyId: actor.companyId },
    include: { brand: { select: { locationId: true } } },
  });
  if (!current) throw new WoltError("Unos nije pronađen.");
  inScope(actor, current.locationId ?? current.brand.locationId);
  await prisma.woltEntry.delete({ where: { id: current.id } });
  await writeAudit(actor, "WOLT_ENTRY_DELETE", "WoltEntry", current.id, "Wolt unos je obrisan.");
}
