import Link from "next/link";
import { redirect } from "next/navigation";
import { decideSwapAction, deleteShiftAction } from "@/app/schedule/actions";
import { NewShiftForm, SwapForm } from "@/app/schedule/ScheduleForms";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { listShifts, listSwaps, locationsFor, peopleForLocation } from "@/lib/ops";
import { SHIFT_LABELS, addIsoDays, daysUntil, mondayOf, monthBounds, zagrebDay, zagrebTime } from "@/lib/ops-rules";
import { canManageEmployees } from "@/lib/permissions";
import { loadLabourWarnings } from "@/lib/roster-plan";

export const dynamic = "force-dynamic";

function zagrebToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ week?: string; view?: string; error?: string }> }) {
  const { week, view, error } = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const anchor = week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : zagrebToday();
    const monthView = view === "month";
    const startIso = mondayOf(anchor);
    const month = monthBounds(anchor);
    const days = monthView ? daysUntil(month.start, month.next) : Array.from({ length: 7 }, (_, index) => addIsoDays(startIso, index));
    const rangeStart = monthView ? month.start : addIsoDays(startIso, -1);
    const rangeEnd = monthView ? month.next : addIsoDays(startIso, 8);
    const from = new Date(`${rangeStart}T00:00:00.000Z`);
    const to = new Date(`${rangeEnd}T00:00:00.000Z`);
    const manager = canManageEmployees(user.role);
    const [shifts, swaps, locations, people] = await Promise.all([
      listShifts(user, from, to),
      listSwaps(user),
      locationsFor(user),
      peopleForLocation(user),
    ]);
    const visible = shifts.filter((shift) => days.includes(zagrebDay(shift.startsAt)));
    const labourWarnings = manager ? await loadLabourWarnings(user, from, to).catch(() => []) : [];
    return (
      <AppShell user={user} active="schedule" crumb="Raspored">
        <div className="welcome">
          <div>
            <div className="eyebrow">RASPORED</div>
            <h1 className="page-title">{monthView ? `Mjesec ${month.start.slice(0, 7)}` : `Tjedan ${startIso}`}</h1>
            <p className="lead">Vremena su u Europe/Zagreb. <Link href="/hours">Radni sati</Link></p>
          </div>
          <div className="row-actions">
            <Link className="text-button" href={`/schedule?week=${addIsoDays(anchor, monthView ? -32 : -7)}${monthView ? "&view=month" : ""}`}>{monthView ? "Prethodni mjesec" : "Prethodni tjedan"}</Link>
            <Link className="text-button" href={`/schedule?week=${addIsoDays(anchor, monthView ? 32 : 7)}${monthView ? "&view=month" : ""}`}>{monthView ? "Sljedeći mjesec" : "Sljedeći tjedan"}</Link>
            <Link className="text-button" href={monthView ? `/schedule?week=${startIso}` : `/schedule?week=${anchor}&view=month`}>{monthView ? "Tjedni prikaz" : "Mjesečni prikaz"}</Link>
          </div>
        </div>
        {error ? <div className="form-error">{error}</div> : null}
        {labourWarnings.length > 0 ? (
          <section className="history" aria-label="Upozorenja Zakona o radu">
            <h2>Upozorenja Zakona o radu</h2>
            <p className="lead">Upozorenja ne blokiraju unos smjene. Evidencija radnog vremena ostaje po Pravilniku NN 55/24. <Link href="/roster-plan">Plan rada i prognoza</Link></p>
            <ul className="alert-list">
              {labourWarnings.slice(0, 12).map((warning, index) => (
                <li key={`${warning.userId}-${warning.code}-${index}`} className="alert-item">{warning.message}</li>
              ))}
            </ul>
          </section>
        ) : manager ? <p className="lead">Nema upozorenja Zakona o radu za prikazano razdoblje. <Link href="/roster-plan">Plan rada i prognoza</Link></p> : null}
        {manager ? <NewShiftForm locations={locations} people={people} date={startIso} /> : null}
        <div className={monthView ? "stack" : "week-grid"}>
          {days.map((day) => (
            <section key={day}>
              <h2>{new Intl.DateTimeFormat("hr-HR", { weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`))}</h2>
              {visible.filter((shift) => zagrebDay(shift.startsAt) === day).map((shift) => (
                <article key={shift.id} className="shift-card">
                  <strong>{shift.user.fullName}</strong>
                  <span>{SHIFT_LABELS[shift.kind]} · {shift.location.name}</span>
                  <span>{zagrebTime(shift.startsAt)}–{zagrebTime(shift.endsAt)}</span>
                  {manager ? (
                    <form action={deleteShiftAction}>
                      <input type="hidden" name="shiftId" value={shift.id} />
                      <button className="text-button" type="submit">Ukloni</button>
                    </form>
                  ) : null}
                  {shift.user.id === user.id ? <SwapForm shiftId={shift.id} people={people.filter((person) => person.id !== user.id)} /> : null}
                </article>
              ))}
            </section>
          ))}
        </div>
        {swaps.length > 0 ? (
          <section className="history">
            <h2>Zamjene na čekanju</h2>
            <ul>
              {swaps.map((swap) => (
                <li key={swap.id}>
                  <span>{swap.requestedBy.fullName} → {swap.target.fullName}, {swap.shift.location.name}, {zagrebTime(swap.shift.startsAt)}</span>
                  <form action={decideSwapAction}>
                    <input type="hidden" name="swapId" value={swap.id} />
                    <button className="text-button" name="accept" value="1" type="submit">Prihvati</button>
                    <button className="text-button" name="accept" value="0" type="submit">Odbij</button>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("schedule", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Raspored treba migraciju faze 3." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
