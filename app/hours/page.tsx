import Link from "next/link";
import { redirect } from "next/navigation";
import { ManualTimeForm } from "@/app/hours/HoursForms";
import { HoursBoard } from "@/app/hours/HoursBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { loadAttendance } from "@/lib/hours";
import {
  addDays,
  enumerateDays,
  formatMonthTitle,
  formatRangeLabel,
  parseISODate,
  viewRange,
  zagrebToday,
  type HoursView,
} from "@/lib/hours-view";
import { centsToEuros } from "@/lib/money";
import { locationsFor, openClock, peopleForLocation, salaryByLocation } from "@/lib/ops";
import { formatMinutes, zagrebTime } from "@/lib/ops-rules";
import { canManageEmployees, canSeeSalary } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function HoursPage({ searchParams }: { searchParams: Promise<{ view?: string; anchor?: string }> }) {
  const params = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const today = zagrebToday();
    const view: HoursView = params.view === "month" ? "month" : "biweekly";
    const anchor = params.anchor && parseISODate(params.anchor) ? params.anchor : today;
    const range = viewRange(view, anchor);
    const cursor = today >= range.from && today <= range.to ? today : range.from;
    const manager = canManageEmployees(user.role);
    const [attendance, clock, locations, people, salaries] = await Promise.all([
      loadAttendance(user, range.from, range.to),
      openClock(user),
      locationsFor(user),
      manager ? peopleForLocation(user) : Promise.resolve([]),
      salaryByLocation(user),
    ]);
    const label = view === "month" ? formatMonthTitle(range.from) : formatRangeLabel(range.from, range.to);
    const prevAnchor = view === "month" ? addDays(range.from, -1) : addDays(range.from, -14);
    const nextAnchor = view === "month" ? addDays(range.to, 1) : addDays(range.from, 14);
    const byUser = rollup(attendance.logs);

    return (
      <AppShell user={user} active="hours" crumb="Radni sati">
        <div className="eyebrow">RADNI SATI</div>
        <h1 className="page-title">{manager ? "Zajednička tablica evidencije" : "Moja evidencija radnog vremena"}</h1>
        <p className="lead">
          {manager
            ? view === "month"
              ? "Svi dani odabranog mjeseca i zbroj sati po zaposleniku."
              : "Prikaz ide po dva tjedna, od ponedjeljka do nedjelje."
            : "Vidite samo vlastite sate, bilješke i oznake dopusta ili bolovanja."}{" "}
          <Link href={`/api/hours/export?from=${range.from}&to=${range.to}`}>Izvoz CSV</Link>
        </p>
        {clock ? <p className="form-ok">Dolazak je otvoren od {zagrebTime(clock.startedAt)} ({clock.location.name}). Prijava i odjava rade se na kiosk tabletu.</p> : <p className="lead">Prijava i odjava rade se na kiosk tabletu ili skeniranjem QR koda.</p>}
        {manager ? <ManualTimeForm locations={locations} people={people} /> : null}
        <div className="hours-toolbar">
          <div className="view-toggle" role="group" aria-label="Vrsta prikaza">
            <Link href={hoursHref("biweekly", cursor)} aria-current={view === "biweekly" ? "page" : undefined}>Dvotjedni prikaz</Link>
            <Link href={hoursHref("month", cursor)} aria-current={view === "month" ? "page" : undefined}>Mjesečni prikaz</Link>
          </div>
          <div className="hours-period">
            <strong>{label}</strong>
            <span>{view === "month" ? "Cijeli mjesec" : "14 dana"}</span>
          </div>
          <nav className="hours-nav" aria-label="Kretanje po razdoblju">
            <Link href={hoursHref(view, prevAnchor)}>{view === "month" ? "← Prethodni mjesec" : "← Prethodna 2 tjedna"}</Link>
            <Link className="is-today" href={hoursHref(view, today)}>Danas</Link>
            <Link href={hoursHref(view, nextAnchor)}>{view === "month" ? "Sljedeći mjesec →" : "Sljedeća 2 tjedna →"}</Link>
          </nav>
        </div>
        <ul className="hours-legend">
          <li><span className="swatch weekend" /> Vikend</li>
          <li><span className="swatch holiday" /> Blagdan</li>
          <li><span className="swatch today" /> Danas</li>
          <li>GO godišnji</li>
          <li>BO bolovanje</li>
          <li>SL slobodan dan</li>
          <li>NP neplaćeni dopust</li>
        </ul>
        <p className="hours-scope">
          {manager
            ? "Kliknite ćeliju bilo kojeg zaposlenika da upišete, izmijenite ili obrišete taj dan."
            : "Danas možete upisati ili ispraviti vlastite sate. Prošle dane mijenja samo vlasnik ili voditelj."}
        </p>
        <HoursBoard
          view={view}
          days={enumerateDays(range.from, range.to, today)}
          employees={attendance.employees}
          logs={attendance.logs}
          marks={attendance.marks}
          locations={locations}
          currentUserId={user.id}
          canManage={manager}
          today={today}
          periodLabel={label}
        />
        <section className="history">
          <h2>Sati po zaposleniku</h2>
          <ul>
            {byUser.map((row) => (
              <li key={row.name}><span>{row.name}: rad {formatMinutes(row.clock)}, prekovremeno {formatMinutes(row.overtime)}</span></li>
            ))}
          </ul>
        </section>
        {canSeeSalary(user.role) ? (
          <section className="history">
            <h2>Mjesečne plaće dodijeljenih zaposlenika</h2>
            <p className="lead">Ovo je zbroj unesenih mjesečnih plaća, ne izračun satnice.</p>
            <ul>{salaries.map((row) => <li key={row.name}><span>{row.name}: {centsToEuros(row.cents)} EUR</span></li>)}</ul>
          </section>
        ) : null}
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("hours", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Radni sati trebaju migraciju faze 3." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}

function hoursHref(view: HoursView, anchor: string) {
  return `/hours?${new URLSearchParams({ view, anchor }).toString()}`;
}

function rollup(logs: { employeeName: string; kind: "CLOCK" | "OVERTIME"; minutes: number }[]) {
  const rows = new Map<string, { name: string; clock: number; overtime: number }>();
  for (const log of logs) {
    const row = rows.get(log.employeeName) ?? { name: log.employeeName, clock: 0, overtime: 0 };
    if (log.kind === "OVERTIME") row.overtime += log.minutes;
    else row.clock += log.minutes;
    rows.set(log.employeeName, row);
  }
  return [...rows.values()];
}
