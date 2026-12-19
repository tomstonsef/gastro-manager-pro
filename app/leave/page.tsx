import { redirect } from "next/navigation";
import { LeaveBalanceForm, LeaveCancelForm, LeaveDecisionForm, LeaveRequestForm } from "@/app/leave/LeaveForms";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import {
  currentLeaveYear,
  leaveLocations,
  leaveOverlapWarnings,
  listLeaveRequests,
  listTeamLeaveBalances,
  loadLeaveBalance,
} from "@/lib/leave";
import { LEAVE_STATUS_LABELS, LEAVE_TYPE_LABELS } from "@/lib/leave-rules";
import { canManageLeave } from "@/lib/permissions";
import { STORAGE_MISSING_MESSAGE, storageConfigured } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function LeavePage({
  searchParams,
}: {
  searchParams: Promise<{ locationId?: string; year?: string; error?: string; saved?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const manager = canManageLeave(user.role);
    const locations = await leaveLocations(user);
    const locationId = query.locationId && locations.some((row) => row.id === query.locationId) ? query.locationId : undefined;
    const year = Number(query.year) || currentLeaveYear();
    const [requests, ownBalance, team, overlaps] = await Promise.all([
      listLeaveRequests(user, locationId),
      loadLeaveBalance(user, user.id, year),
      manager ? listTeamLeaveBalances(user, year, locationId) : Promise.resolve([]),
      manager ? leaveOverlapWarnings(user, locationId) : Promise.resolve([]),
    ]);
    const pending = requests.filter((row) => row.status === "PENDING");
    return (
      <AppShell user={user} active="leave" crumb="Godišnji i odsustva">
        <div className="eyebrow">ODSUSTVA</div>
        <h1 className="page-title">Godišnji i odsustva</h1>
        <p className="lead">Zahtjevi za godišnji odmor, slobodne dane, bolovanja i neplaćeni dopust. Odobreni dani odmah ulaze u raspored i evidenciju.</p>
        {query.saved === "1" ? <div className="form-ok">Spremljeno.</div> : null}
        {query.error ? <div className="form-error">{query.error}</div> : null}
        {storageConfigured() ? null : <div className="form-error">{STORAGE_MISSING_MESSAGE}</div>}
        <form className="inline-form" method="get">
          <select name="locationId" defaultValue={locationId ?? ""}>
            <option value="">Sve lokacije</option>
            {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
          <input name="year" type="number" min={2000} max={2100} defaultValue={year} />
          <button className="primary" type="submit">Filtriraj</button>
        </form>
        <section className="history">
          <h2>Stanje godišnjeg odmora {year}.</h2>
          <div className="leave-balance">
            <div className="stat"><span>UKUPNO DANA</span><strong>{ownBalance.totalDays}</strong><small>Pravo {ownBalance.entitlementDays} + prijenos {ownBalance.carryoverDays}</small></div>
            <div className="stat"><span>ISKORIŠTENO</span><strong>{ownBalance.usedDays}</strong><small>Odobreni GO</small></div>
            <div className="stat"><span>NA ČEKANJU</span><strong>{ownBalance.pendingDays}</strong><small>Predani GO zahtjevi</small></div>
            <div className="stat"><span>PREOSTALO</span><strong>{ownBalance.remainingDays}</strong><small>Nakon iskorištenog i čekanja</small></div>
          </div>
        </section>
        <LeaveRequestForm locations={locations} defaultLocationId={locationId ?? locations[0]?.id ?? user.locationIds[0] ?? ""} />
        {manager ? (
          <section className="history">
            <h2>Red čekanja</h2>
            {pending.length === 0 ? <p className="empty-note">Nema zahtjeva na čekanju.</p> : pending.map((row) => (
              <article className="panel" key={row.id}>
                <strong>{row.employeeName}</strong>
                <p>{LEAVE_TYPE_LABELS[row.type]} · {row.startDate} – {row.endDate} · {row.workingDays} radnih / {row.calendarDays} kalendarskih</p>
                {row.note ? <p>{row.note}</p> : null}
                {row.hasAttachment ? <p><a href={`/api/leave/${row.id}/file`}>{row.fileName}</a></p> : null}
                <LeaveDecisionForm id={row.id} />
              </article>
            ))}
          </section>
        ) : null}
        {manager && overlaps.length > 0 ? (
          <section className="history">
            <h2>Preklapanja u timu</h2>
            <ul>
              {overlaps.slice(0, 20).map((warning) => (
                <li key={`${warning.date}-${warning.group}`}><span>{warning.date}: {warning.people.join(", ")} ({warning.group})</span></li>
              ))}
            </ul>
          </section>
        ) : null}
        {manager ? (
          <section className="history">
            <h2>Pregled tima</h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Zaposlenik</th><th>Ukupno</th><th>Iskorišteno</th><th>Čekanje</th><th>Preostalo</th><th>Izmjena</th></tr></thead>
                <tbody>
                  {team.map((row) => (
                    <tr key={row.userId}>
                      <td>{row.fullName}<span>{row.jobTitle ?? row.role}</span></td>
                      <td>{row.totalDays}</td>
                      <td>{row.usedDays}</td>
                      <td>{row.pendingDays}</td>
                      <td>{row.remainingDays}</td>
                      <td><LeaveBalanceForm userId={row.userId} year={year} entitlementDays={row.entitlementDays} carryoverDays={row.carryoverDays} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}
        <section className="history">
          <h2>{manager ? "Svi zahtjevi" : "Moji zahtjevi"}</h2>
          <div className="stack">
            {requests.map((row) => (
              <article className="panel" key={row.id}>
                <strong>{manager ? `${row.employeeName} · ` : ""}{LEAVE_TYPE_LABELS[row.type]}</strong>
                <p>{row.startDate} – {row.endDate} · {row.workingDays} radnih / {row.calendarDays} kalendarskih · {row.locationName}</p>
                <span className={row.status === "APPROVED" ? "tag ready" : row.status === "PENDING" ? "tag warn" : "tag"}>{LEAVE_STATUS_LABELS[row.status]}</span>
                {row.note ? <p>{row.note}</p> : null}
                {row.decisionNote ? <p>Odluka: {row.decisionNote}</p> : null}
                {row.hasAttachment ? <p><a href={`/api/leave/${row.id}/file`}>{row.fileName}</a></p> : null}
                {row.status === "PENDING" || (manager && row.status === "APPROVED") ? <LeaveCancelForm id={row.id} /> : null}
              </article>
            ))}
            {requests.length === 0 ? <p className="empty-note">Još nema zahtjeva.</p> : null}
          </div>
        </section>
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Tablice odsustava još nisu u bazi." body="Primijenite migraciju 20261219230000_leave_accounting." />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("leave", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Modul odsustava treba PostgreSQL." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
