import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { canManageEmployees } from "@/lib/permissions";
import { ROLE_LABELS } from "@/lib/roles";
import { sanitaryByUser } from "@/lib/ops";
import { sanitaryLabel } from "@/lib/ops-rules";
import { listEmployees, recentAudit, StaffError } from "@/lib/staff";
import { StatusCard } from "@/components/StatusCard";

export const dynamic = "force-dynamic";

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<{ archived?: string }> }) {
  const { archived } = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageEmployees(user.role)) redirect("/");
    const showArchived = archived === "1";
    const [employees, audit] = await Promise.all([
      listEmployees(user, showArchived),
      recentAudit(user),
    ]);
    const sanitary = await sanitaryByUser(user, employees.map((employee) => employee.id));
    const now = new Date();
    return (
      <AppShell user={user} active="employees" crumb="Zaposlenici">
        <div className="welcome">
          <div>
            <div className="eyebrow">ZAPOSLENICI</div>
            <h1>{showArchived ? "Arhiva zaposlenika" : "Aktivni zaposlenici"}</h1>
            <p>Podaci su ograničeni na vašu tvrtku i lokacije koje smijete vidjeti.</p>
          </div>
          <div className="row-actions">
            <Link className="text-button" href={showArchived ? "/employees" : "/employees?archived=1"}>
              {showArchived ? "Prikaži aktivne" : "Prikaži arhivu"}
            </Link>
            <Link className="primary setup-link" href="/employees/new">
              Dodaj zaposlenika
            </Link>
          </div>
        </div>
        {employees.length === 0 ? (
          <p className="empty-note">Nema zaposlenika u ovom prikazu.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ime</th>
                  <th>Radno mjesto</th>
                  <th>Lokacije</th>
                  <th>Ovlast</th>
                  <th>Status</th>
                  <th>Sanitarna</th>
                </tr>
              </thead>
              <tbody>
                {employees.map((employee) => (
                  <tr key={employee.id}>
                    <td>
                      <Link href={`/employees/${employee.id}`}>{employee.fullName}</Link>
                      {employee.phone ? <span>{employee.phone}</span> : null}
                    </td>
                    <td>{employee.jobTitle || "—"}</td>
                    <td>
                      <div className="location-badges">
                        {(employee.locations.length > 0 ? employee.locations : [{ id: "none", name: employee.locationName }]).map((location) => (
                          <span className="location-badge" key={location.id}>{location.name}</span>
                        ))}
                      </div>
                    </td>
                    <td>{ROLE_LABELS[employee.role]}</td>
                    <td>{employee.status === "ARCHIVED" ? "Arhiviran" : employee.status === "SUSPENDED" ? "Obustavljen" : "Aktivan"}</td>
                    <td>{(() => {
                      const card = sanitaryLabel(sanitary.get(employee.id) ?? null, now);
                      const tone = card.tone === "expired" ? "tag bad" : card.tone === "soon" ? "tag warn" : card.tone === "ok" ? "tag ready" : "tag";
                      return <span className={tone}>{card.text}</span>;
                    })()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {audit.length > 0 ? (
          <section className="history">
            <h2>Evidencija promjena</h2>
            <ul>
              {audit.map((entry) => (
                <li key={entry.id}>
                  <time dateTime={entry.createdAt.toISOString()}>
                    {new Intl.DateTimeFormat("hr-HR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Zagreb" }).format(entry.createdAt)}
                  </time>
                  <span>
                    {entry.actor?.fullName ? `${entry.actor.fullName}: ` : ""}
                    {entry.summary}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </AppShell>
    );
  } catch (error) {
    if (error instanceof StaffError) {
      return <StatusCard eyebrow="ZAPOSLENICI" title="Pristup nije dopušten." body={error.message} href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("employees", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Zaposlenici trebaju PostgreSQL i pokrenutu migraciju faze 2." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
