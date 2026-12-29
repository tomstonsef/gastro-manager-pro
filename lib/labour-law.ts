import { weekdayMonday } from "@/lib/leave-rules";
import { addIsoDays, mondayOf, zagrebDay, zagrebTime } from "@/lib/ops-rules";
import {
  DAILY_REST_HOURS,
  FULL_TIME_WEEKLY_HOURS,
  MINOR_AGE,
  MINOR_DAILY_HOURS,
  MINOR_WEEKLY_HOURS,
  NIGHT_END_HOUR,
  NIGHT_START_HOUR,
  WEEKLY_REST_HOURS,
  WEEKLY_REST_WITH_DAILY_HOURS,
  yearlyOvertimeCap,
  type Phase2SettingsView,
} from "@/lib/phase2-rules";

export type LabourShift = {
  id: string;
  userId: string;
  fullName: string;
  startsAt: Date;
  endsAt: Date;
  kind: string;
};

export type LabourWarning = {
  userId: string;
  fullName: string;
  code: string;
  message: string;
  date: string;
};

function hoursBetween(from: Date, to: Date): number {
  return (to.getTime() - from.getTime()) / 3_600_000;
}

function shiftHours(shift: LabourShift): number {
  return Math.max(0, hoursBetween(shift.startsAt, shift.endsAt));
}

function ageOn(dateOfBirth: string, onDate: string): number {
  const birthYear = Number(dateOfBirth.slice(0, 4));
  const birthMonth = Number(dateOfBirth.slice(5, 7));
  const birthDay = Number(dateOfBirth.slice(8, 10));
  const year = Number(onDate.slice(0, 4));
  const month = Number(onDate.slice(5, 7));
  const day = Number(onDate.slice(8, 10));
  let age = year - birthYear;
  if (month < birthMonth || (month === birthMonth && day < birthDay)) age -= 1;
  return age;
}

function nightOverlapHours(startsAt: Date, endsAt: Date): number {
  let nightMs = 0;
  for (let cursor = startsAt.getTime(); cursor < endsAt.getTime(); cursor += 15 * 60_000) {
    const stamp = new Date(cursor);
    const hour = Number(zagrebTime(stamp).slice(0, 2));
    if (hour >= NIGHT_START_HOUR || hour < NIGHT_END_HOUR) nightMs += Math.min(15 * 60_000, endsAt.getTime() - cursor);
  }
  return nightMs / 3_600_000;
}

function combineGuess(isoDate: string, hour: number): Date {
  const utc = new Date(`${isoDate}T${String(hour).padStart(2, "0")}:00:00Z`);
  const zagrebWall = new Date(utc.toLocaleString("en-US", { timeZone: "Europe/Zagreb" }));
  return new Date(utc.getTime() + (utc.getTime() - zagrebWall.getTime()));
}

export function checkLabourLaw(input: {
  shifts: LabourShift[];
  settings: Phase2SettingsView;
  dateOfBirthByUser?: Map<string, string>;
  overtimeHoursByUserYear?: Map<string, number>;
}): LabourWarning[] {
  const warnings: LabourWarning[] = [];
  const work = input.shifts.filter((shift) => shift.kind === "WORK").sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const byUser = new Map<string, LabourShift[]>();
  for (const shift of work) {
    const list = byUser.get(shift.userId) ?? [];
    list.push(shift);
    byUser.set(shift.userId, list);
  }

  for (const [userId, shifts] of byUser) {
    const name = shifts[0]?.fullName ?? "";
    for (let index = 1; index < shifts.length; index += 1) {
      const prev = shifts[index - 1]!;
      const current = shifts[index]!;
      const rest = hoursBetween(prev.endsAt, current.startsAt);
      if (rest >= 0 && rest < DAILY_REST_HOURS) {
        warnings.push({
          userId,
          fullName: name,
          code: "DAILY_REST",
          date: zagrebDay(current.startsAt),
          message: `${name}: dnevni odmor ${rest.toFixed(1)} h između ${zagrebTime(prev.endsAt)} i ${zagrebTime(current.startsAt)} (Zakon o radu: najmanje 12 h).`,
        });
      }
    }

    const weeks = new Map<string, LabourShift[]>();
    for (const shift of shifts) {
      const week = mondayOf(zagrebDay(shift.startsAt));
      const list = weeks.get(week) ?? [];
      list.push(shift);
      weeks.set(week, list);
    }

    for (const [week, weekShifts] of weeks) {
      const hours = weekShifts.reduce((sum, shift) => sum + shiftHours(shift), 0);
      if (hours > input.settings.weeklyHourLimit) {
        warnings.push({
          userId,
          fullName: name,
          code: "WEEKLY_HOURS",
          date: week,
          message: `${name}: ${hours.toFixed(1)} h u tjednu ${week} (najviše ${input.settings.weeklyHourLimit} h uključujući prekovremeni).`,
        });
      }
      const overtime = Math.max(0, hours - FULL_TIME_WEEKLY_HOURS);
      if (overtime > 0 && hours > FULL_TIME_WEEKLY_HOURS) {
        warnings.push({
          userId,
          fullName: name,
          code: "WEEKLY_OVERTIME",
          date: week,
          message: `${name}: ${overtime.toFixed(1)} h iznad 40 h u tjednu ${week}.`,
        });
      }

      const restGaps: number[] = [];
      const ordered = [...weekShifts].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
      const weekStart = combineGuess(week, 0);
      const weekEnd = combineGuess(addIsoDays(week, 7), 0);
      if (ordered[0]) restGaps.push(hoursBetween(weekStart, ordered[0].startsAt));
      for (let index = 1; index < ordered.length; index += 1) {
        restGaps.push(hoursBetween(ordered[index - 1]!.endsAt, ordered[index]!.startsAt));
      }
      if (ordered.length > 0) restGaps.push(hoursBetween(ordered[ordered.length - 1]!.endsAt, weekEnd));
      const longest = restGaps.length ? Math.max(...restGaps) : 0;
      if (ordered.length > 0 && longest < WEEKLY_REST_WITH_DAILY_HOURS) {
        const weeklyOnly = longest >= WEEKLY_REST_HOURS;
        warnings.push({
          userId,
          fullName: name,
          code: "WEEKLY_REST",
          date: week,
          message: weeklyOnly
            ? `${name}: tjedni odmor ${longest.toFixed(1)} h u tjednu ${week} (Zakon o radu: 24 h tjednog + 12 h dnevnog odmora).`
            : `${name}: nema 24 h neprekidnog tjednog odmora u tjednu ${week} (najduži razmak ${longest.toFixed(1)} h).`,
        });
      }

      const birth = input.dateOfBirthByUser?.get(userId);
      if (birth) {
        const minor = weekShifts.some((shift) => ageOn(birth, zagrebDay(shift.startsAt)) < MINOR_AGE);
        if (minor) {
          if (hours > MINOR_WEEKLY_HOURS) {
            warnings.push({
              userId,
              fullName: name,
              code: "MINOR_WEEKLY",
              date: week,
              message: `${name}: maloljetnik ima ${hours.toFixed(1)} h u tjednu ${week} (najviše 40 h).`,
            });
          }
          for (const shift of weekShifts) {
            const dayHours = shiftHours(shift);
            if (dayHours > MINOR_DAILY_HOURS) {
              warnings.push({
                userId,
                fullName: name,
                code: "MINOR_DAILY",
                date: zagrebDay(shift.startsAt),
                message: `${name}: maloljetnik radi ${dayHours.toFixed(1)} h dana ${zagrebDay(shift.startsAt)} (najviše 8 h).`,
              });
            }
          }
        }
      }
    }

    const yearHours = new Map<string, number>();
    for (const shift of shifts) {
      const year = zagrebDay(shift.startsAt).slice(0, 4);
      yearHours.set(year, (yearHours.get(year) ?? 0) + shiftHours(shift));
    }
    for (const [year, hours] of yearHours) {
      const weeksInYear = 52;
      const overtime = Math.max(0, hours - FULL_TIME_WEEKLY_HOURS * weeksInYear);
      const recorded = input.overtimeHoursByUserYear?.get(`${userId}:${year}`) ?? overtime;
      const cap = yearlyOvertimeCap(input.settings);
      if (recorded > cap) {
        warnings.push({
          userId,
          fullName: name,
          code: "YEARLY_OVERTIME",
          date: `${year}-01-01`,
          message: `${name}: prekovremeni ${recorded.toFixed(1)} h u ${year}. (najviše ${cap} h ${input.settings.collectiveAgreementOvertime ? "uz kolektivni ugovor" : "bez kolektivnog ugovora"}).`,
        });
      }
    }

    for (const shift of shifts) {
      const night = nightOverlapHours(shift.startsAt, shift.endsAt);
      if (night >= 3) {
        warnings.push({
          userId,
          fullName: name,
          code: "NIGHT_WORK",
          date: zagrebDay(shift.startsAt),
          message: `${name}: noćni rad ${night.toFixed(1)} h (${zagrebTime(shift.startsAt)}–${zagrebTime(shift.endsAt)}, 22:00–06:00). Provjerite pristanak i evidenciju NN 55/24.`,
        });
      }
      const birth = input.dateOfBirthByUser?.get(shift.userId);
      if (birth && ageOn(birth, zagrebDay(shift.startsAt)) < MINOR_AGE && night > 0) {
        warnings.push({
          userId,
          fullName: name,
          code: "MINOR_NIGHT",
          date: zagrebDay(shift.startsAt),
          message: `${name}: maloljetnik ne smije raditi noću (${zagrebTime(shift.startsAt)}–${zagrebTime(shift.endsAt)}).`,
        });
      }
    }
  }

  return warnings;
}

export function plannedHours(shift: { startsAt: Date; endsAt: Date; kind: string }): number {
  if (shift.kind !== "WORK") return 0;
  return Math.max(0, hoursBetween(shift.startsAt, shift.endsAt));
}

export function weekdayLabel(isoDate: string): string {
  const labels = ["pon", "uto", "sri", "čet", "pet", "sub", "ned"];
  return labels[weekdayMonday(isoDate)] ?? isoDate;
}
