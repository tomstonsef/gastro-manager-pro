// Pure time helpers for the kiosk clock. Every business day is a Europe/Zagreb
// calendar day, so range queries must use Zagreb midnight, not UTC midnight.

const ZAGREB = "Europe/Zagreb";
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

const partsFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: ZAGREB,
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
});

// Offset of Europe/Zagreb from UTC at the given instant, in milliseconds (+1h or +2h).
export function zagrebOffsetMs(instant: Date): number {
  const parts = Object.fromEntries(partsFormat.formatToParts(instant).map((part) => [part.type, part.value]));
  const wallClockAsUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  const wholeSecond = Math.floor(instant.getTime() / 1000) * 1000;
  return wallClockAsUtc - wholeSecond;
}

// Converts a Zagreb wall-clock date + time ("2027-01-01", "08:30") into an absolute instant.
export function zagrebLocalToDate(day: string, time: string): Date | null {
  if (!DAY_RE.test(day)) return null;
  const match = TIME_RE.exec(time);
  if (!match) return null;
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? 0);
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  const naive = Date.UTC(year, month - 1, date, hours, minutes, seconds);
  if (Number.isNaN(naive)) return null;
  // Date.UTC silently rolls 2027-02-30 into March; reject anything that does not round-trip.
  const check = new Date(naive);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== date) return null;
  // Resolve twice so instants next to a DST switch land on the right offset.
  const first = naive - zagrebOffsetMs(new Date(naive));
  const second = naive - zagrebOffsetMs(new Date(first));
  return new Date(second);
}

// Half-open [start, end) range covering one Zagreb calendar day.
export function zagrebDayRange(day: string): { start: Date; end: Date } | null {
  const start = zagrebLocalToDate(day, "00:00");
  if (!start) return null;
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const next = new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10);
  const end = zagrebLocalToDate(next, "00:00");
  if (!end) return null;
  return { start, end };
}

// Reads a timestamp from a form. Values with an explicit offset (Z, +01:00) are
// taken as they are. Bare local values such as "2027-01-01T08:30" (datetime-local)
// are read as Zagreb wall-clock time, never as the server's timezone.
export function parseZagrebInput(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)$/.exec(trimmed);
  if (!match) return null;
  return zagrebLocalToDate(match[1]!, match[2]!);
}
