import Link from "next/link";
import { redirect } from "next/navigation";
import { ClockForm, ManualTimeForm } from "@/app/hours/HoursForms";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { centsToEuros } from "@/lib/money";
import { listTimeEntries, locationsFor, openClock, peopleForLocation, salaryByLocation, summarizeHours } from "@/lib/ops";
import { addIsoDays, formatMinutes, mondayOf, zagrebTime } from "@/lib/ops-rules";
import { canManageEmployees, canSeeSalary } from "@/lib/permissions";

export const dynamic = "force-dynamic";

function zagrebToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export default async function HoursPage() {
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const start = mondayOf(zagrebToday());
    const from = new Date(`${start}T00:00:00.000Z`);
    const to = new Date(`${addIsoDays(start, 7)}T00:00:00.000Z`);
    const manager = canManageEmployees(user.role);
    const [entries, clock, locations, people, salaries] = await Promise.all([
      listTimeEntries(user, from, to),
      openClock(user),
      locationsFor(user),
      manager ? peopleForLocation(user) : Promise.resolve([]),
      salaryByLocation(user),
    ]);
    const summary = summarizeHours(entries);
    return (
      <AppShell user={user} active="hours" crumb="Radni sati">
        <div className="eyebrow">RADNI SATI</div>
        <h1 className="page-title">Ovaj tjedan</h1>
        <p className="lead">Dolazak, odlazak i prekovremeni sati. <Link href={`/api/hours/export?from=${start}&to=${addIsoDays(start, 6)}`}>Izvoz CSV</Link></p>
        {clock ? <p className="form-ok">Dolazak je otvoren od {zagrebTime(clock.startedAt)} ({clock.location.name}).</p> : null}
        <ClockForm locations={locations} open={Boolean(clock)} />
        {manager ? <ManualTimeForm locations={locations} people={people} /> : null}
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Zaposlenik</th><th>Lokacija</th><th>Vrsta</th><th>Vrijeme</th><th>Trajanje</th></tr></thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td>{entry.user.fullName}</td>
                  <td>{entry.location.name}</td>
                  <td>{entry.kind === "OVERTIME" ? "Prekovremeno" : "Dolazak"}</td>
                  <td>{zagrebTime(entry.startedAt)}{entry.endedAt ? `–${zagrebTime(entry.endedAt)}` : " · traje"}</td>
                  <td>{entry.endedAt ? formatMinutes(Math.round((entry.endedAt.getTime() - entry.startedAt.getTime()) / 60000)) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <section className="history">
          <h2>Sati po zaposleniku</h2>
          <ul>
            {summary.byUser.map((row) => <li key={row.name}><span>{row.name}: rad {formatMinutes(row.clock)}, prekovremeno {formatMinutes(row.overtime)}</span></li>)}
            {summary.byLocation.map((row) => <li key={row.name}><span>{row.name}: rad {formatMinutes(row.clock)}, prekovremeno {formatMinutes(row.overtime)}</span></li>)}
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
