import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { forecastRange, hourlyShare, parseOrderHour, type SalesDay } from "@/lib/forecast-rules";
import { canManageFinance } from "@/lib/permissions";
import { decimal, locationScope, Phase2Error } from "@/lib/phase2";
import { PHASE2_FORBIDDEN } from "@/lib/phase2-rules";
import { isoDate, utcDate } from "@/lib/phase2-rules";
import { prisma } from "@/lib/prisma";
import { isWoltPayment } from "@/lib/weekly-result-rules";
import { addIsoDays } from "@/lib/ops-rules";

function assertReader(actor: CurrentUser) {
  if (!canManageFinance(actor.role)) throw new Phase2Error(PHASE2_FORBIDDEN);
}

export async function loadSalesHistory(actor: CurrentUser, from: string, to: string): Promise<SalesDay[]> {
  const rows = await prisma.remarisDailySales.findMany({
    where: {
      companyId: actor.companyId,
      date: { gte: utcDate(from), lte: utcDate(to) },
      ...locationScope(actor),
    },
    select: { date: true, locationId: true, netAmount: true, paymentType: true },
  });
  const byKey = new Map<string, SalesDay>();
  for (const row of rows) {
    const date = isoDate(row.date);
    const key = `${date}|${row.locationId ?? ""}`;
    const current = byKey.get(key) ?? { date, locationId: row.locationId, net: 0, woltNet: 0 };
    current.net += decimal(row.netAmount);
    if (isWoltPayment(row.paymentType)) current.woltNet += decimal(row.netAmount);
    byKey.set(key, current);
  }

  const covered = new Set([...byKey.values()].map((day) => `${day.date}|${day.locationId ?? ""}`));
  try {
    const orders = await prisma.woltOrder.findMany({
      where: {
        orderDate: { gte: utcDate(from), lte: utcDate(to) },
        period: { companyId: actor.companyId, ...locationScope(actor) },
      },
      select: { orderDate: true, valueNet: true, period: { select: { locationId: true } } },
    });
    for (const order of orders) {
      const date = isoDate(order.orderDate);
      const locationId = order.period.locationId;
      const key = `${date}|${locationId ?? ""}`;
      if (covered.has(key)) continue;
      const current = byKey.get(key) ?? { date, locationId, net: 0, woltNet: 0 };
      current.net += decimal(order.valueNet);
      current.woltNet += decimal(order.valueNet);
      byKey.set(key, current);
    }
  } catch {
    // Wolt orders stay optional; Remaris daily sales remain the primary history.
  }

  return [...byKey.values()].map((day) => ({
    ...day,
    net: Math.round(day.net * 100) / 100,
    woltNet: Math.round(day.woltNet * 100) / 100,
  }));
}

export async function loadForecastBoard(actor: CurrentUser, input: {
  from: string;
  to: string;
  locationId?: string | null;
  hourDate?: string | null;
}) {
  assertReader(actor);
  const locationId = input.locationId?.trim() || null;
  if (locationId && !actor.managesAllLocations && !actor.locationIds.includes(locationId)) {
    throw new Phase2Error("Lokacija nije u vašem opsegu.");
  }
  const historyFrom = `${Number(input.from.slice(0, 4)) - 1}-01-01`;
  const history = await loadSalesHistory(actor, historyFrom, input.to);
  const scopedHistory = locationId
    ? history.filter((day) => day.locationId === locationId)
    : collapseCompanyDays(history);
  const actuals = scopedHistory.filter((day) => day.date >= input.from && day.date <= input.to);
  const range = forecastRange({
    from: input.from,
    to: input.to,
    locationId,
    history: scopedHistory,
    actuals,
  });
  const locations = await prisma.location.findMany({
    where: { companyId: actor.companyId, isActive: true, ...(actor.managesAllLocations ? {} : { id: { in: actor.locationIds } }) },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  let hourly: ReturnType<typeof hourlyShare> | null = null;
  const hourDate = input.hourDate && /^\d{4}-\d{2}-\d{2}$/.test(input.hourDate) ? input.hourDate : null;
  if (hourDate) {
    try {
      const orders = await prisma.woltOrder.findMany({
        where: {
          orderDate: utcDate(hourDate),
          period: {
            companyId: actor.companyId,
            ...(locationId ? { locationId } : locationScope(actor)),
          },
        },
        select: { orderTime: true, valueNet: true },
      });
      const parsed = orders
        .map((order) => ({ hour: parseOrderHour(order.orderTime), net: decimal(order.valueNet) }))
        .filter((order): order is { hour: number; net: number } => order.hour !== null);
      hourly = parsed.length > 0 ? hourlyShare(parsed) : null;
    } catch {
      hourly = null;
    }
  }

  return {
    from: input.from,
    to: input.to,
    locationId,
    locations,
    historyDays: range.historyDays,
    accuracy: range.accuracy,
    points: range.points,
    hourly,
    hourDate,
    model: "Ponderirani prosjek istih dana u tjednu × mjesečni indeks × indeks praznika. Splitska turistička sezona ulazi kroz mjesec; ako mjesec nema dovoljno uzorka, koristi se indeks sezone.",
  };
}

function collapseCompanyDays(days: SalesDay[]): SalesDay[] {
  const byDate = new Map<string, SalesDay>();
  for (const day of days) {
    const current = byDate.get(day.date) ?? { date: day.date, locationId: null, net: 0, woltNet: 0 };
    current.net += day.net;
    current.woltNet += day.woltNet;
    byDate.set(day.date, current);
  }
  return [...byDate.values()];
}

export function defaultForecastWindow(today: string): { from: string; to: string } {
  return { from: addIsoDays(today, -13), to: addIsoDays(today, 7) };
}
