import { croatianHolidays, isCroatianHoliday, weekdayMonday } from "@/lib/leave-rules";
import { addIsoDays } from "@/lib/ops-rules";
import { pctOf, roundMoney } from "@/lib/phase2-rules";

export type SalesDay = {
  date: string;
  locationId: string | null;
  net: number;
  woltNet: number;
};

export type ForecastPoint = {
  date: string;
  locationId: string | null;
  weekday: number;
  holiday: string | null;
  touristSeason: boolean;
  forecastNet: number;
  actualNet: number | null;
  woltNet: number | null;
  weekdayBase: number;
  monthIndex: number;
  holidayIndex: number;
  touristIndex: number;
  sampleDays: number;
};

export type ForecastAccuracy = {
  mape: number | null;
  comparedDays: number;
  bias: number | null;
};

const WEEKDAY_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 1];

export function isSplitTouristSeason(isoDate: string): boolean {
  const month = Number(isoDate.slice(5, 7));
  return month >= 5 && month <= 10;
}

export function holidayName(isoDate: string): string | null {
  const year = Number(isoDate.slice(0, 4));
  if (!Number.isInteger(year)) return null;
  return croatianHolidays(year)[isoDate] ?? null;
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function historyBefore(days: SalesDay[], before: string, locationId: string | null): SalesDay[] {
  return days.filter((day) => day.date < before && (locationId === null || day.locationId === locationId) && day.net > 0);
}

export function weekdayWeightedAverage(history: SalesDay[], weekday: number): { value: number; samples: number } {
  const same = history.filter((day) => weekdayMonday(day.date) === weekday).sort((a, b) => b.date.localeCompare(a.date));
  const picked = same.slice(0, WEEKDAY_WEIGHTS.length);
  if (picked.length === 0) return { value: 0, samples: 0 };
  let weighted = 0;
  let weightSum = 0;
  picked.forEach((day, index) => {
    const weight = WEEKDAY_WEIGHTS[index] ?? 1;
    weighted += day.net * weight;
    weightSum += weight;
  });
  return { value: weightSum ? weighted / weightSum : 0, samples: picked.length };
}

export function monthSeasonalIndex(history: SalesDay[], month: number): number {
  const overall = mean(history.map((day) => day.net));
  if (!overall) return 1;
  const monthDays = history.filter((day) => Number(day.date.slice(5, 7)) === month);
  if (monthDays.length < 3) return 1;
  return mean(monthDays.map((day) => day.net)) / overall;
}

export function holidaySeasonalIndex(history: SalesDay[]): number {
  const holidays = history.filter((day) => isCroatianHoliday(day.date)).map((day) => day.net);
  const regular = history.filter((day) => !isCroatianHoliday(day.date)).map((day) => day.net);
  if (holidays.length < 2 || regular.length < 5) return 1;
  const holidayMean = mean(holidays);
  const regularMean = mean(regular);
  if (!regularMean) return 1;
  return holidayMean / regularMean;
}

export function touristSeasonIndex(history: SalesDay[], tourist: boolean, monthIndex: number): number {
  if (monthIndex !== 1) return 1;
  const peak = history.filter((day) => isSplitTouristSeason(day.date)).map((day) => day.net);
  const off = history.filter((day) => !isSplitTouristSeason(day.date)).map((day) => day.net);
  if (peak.length < 5 || off.length < 5) return 1;
  const overall = mean(history.map((day) => day.net));
  if (!overall) return 1;
  return (tourist ? mean(peak) : mean(off)) / overall;
}

export function forecastDay(input: {
  date: string;
  locationId: string | null;
  history: SalesDay[];
  actual?: SalesDay | null;
}): ForecastPoint {
  const history = historyBefore(input.history, input.date, input.locationId);
  const weekday = weekdayMonday(input.date);
  const holiday = holidayName(input.date);
  const touristSeason = isSplitTouristSeason(input.date);
  const weekdayAvg = weekdayWeightedAverage(history, weekday);
  const fallback = history.length ? mean(history.slice(-28).map((day) => day.net)) : 0;
  const weekdayBase = weekdayAvg.samples > 0 ? weekdayAvg.value : fallback;
  const monthIndex = monthSeasonalIndex(history, Number(input.date.slice(5, 7)));
  const holidayIndex = holiday ? holidaySeasonalIndex(history) : 1;
  const touristIndex = touristSeasonIndex(history, touristSeason, monthIndex);
  const forecastNet = roundMoney(weekdayBase * monthIndex * holidayIndex * touristIndex);
  return {
    date: input.date,
    locationId: input.locationId,
    weekday,
    holiday,
    touristSeason,
    forecastNet,
    actualNet: input.actual ? roundMoney(input.actual.net) : null,
    woltNet: input.actual ? roundMoney(input.actual.woltNet) : null,
    weekdayBase: roundMoney(weekdayBase),
    monthIndex: roundMoney(monthIndex * 100) / 100,
    holidayIndex: roundMoney(holidayIndex * 100) / 100,
    touristIndex: roundMoney(touristIndex * 100) / 100,
    sampleDays: history.length,
  };
}

export function mapeAccuracy(points: ForecastPoint[]): ForecastAccuracy {
  const compared = points.filter((point) => point.actualNet !== null && point.actualNet > 0);
  if (compared.length === 0) return { mape: null, comparedDays: 0, bias: null };
  const mape = compared.reduce((sum, point) => sum + Math.abs((point.actualNet! - point.forecastNet) / point.actualNet!), 0) / compared.length;
  const bias = compared.reduce((sum, point) => sum + (point.forecastNet - point.actualNet!), 0) / compared.length;
  return { mape: roundMoney(mape * 100), comparedDays: compared.length, bias: roundMoney(bias) };
}

export function eachIsoDay(from: string, to: string): string[] {
  const days: string[] = [];
  let cursor = from;
  while (cursor <= to && days.length < 400) {
    days.push(cursor);
    cursor = addIsoDays(cursor, 1);
  }
  return days;
}

export function forecastRange(input: {
  from: string;
  to: string;
  locationId: string | null;
  history: SalesDay[];
  actuals: SalesDay[];
}): { points: ForecastPoint[]; accuracy: ForecastAccuracy; historyDays: number } {
  const actualByDate = new Map(input.actuals.filter((day) => input.locationId === null || day.locationId === input.locationId).map((day) => [day.date, day]));
  const points = eachIsoDay(input.from, input.to).map((date) => forecastDay({
    date,
    locationId: input.locationId,
    history: input.history,
    actual: actualByDate.get(date) ?? null,
  }));
  return {
    points,
    accuracy: mapeAccuracy(points),
    historyDays: historyBefore(input.history, input.from, input.locationId).length,
  };
}

export function hourlyShare(orders: { hour: number; net: number }[]): { hour: number; net: number; sharePct: number | null }[] {
  const byHour = new Map<number, number>();
  for (let hour = 0; hour < 24; hour += 1) byHour.set(hour, 0);
  for (const order of orders) {
    if (order.hour < 0 || order.hour > 23) continue;
    byHour.set(order.hour, roundMoney((byHour.get(order.hour) ?? 0) + order.net));
  }
  const total = [...byHour.values()].reduce((sum, value) => sum + value, 0);
  return [...byHour.entries()].map(([hour, net]) => ({ hour, net, sharePct: pctOf(net, total) }));
}

export function parseOrderHour(orderTime: string | null | undefined): number | null {
  if (!orderTime) return null;
  const match = /^(\d{1,2})/.exec(orderTime.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  return hour >= 0 && hour <= 23 ? hour : null;
}
