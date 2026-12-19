import Link from "next/link";
import { redirect } from "next/navigation";
import { ComplianceCreateForm, ComplianceDeleteButton, ComplianceRenewForm } from "@/app/compliance/ComplianceForms";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { complianceLocations, listCompliance, sanitaryStaffSummary } from "@/lib/compliance";
import { COMPLIANCE_CATEGORY_LABELS, COMPLIANCE_STATUS_LABELS } from "@/lib/compliance-rules";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { formatHrDate } from "@/lib/ops-rules";
import { canManageCompliance, canManageEmployees } from "@/lib/permissions";
import { STORAGE_MISSING_MESSAGE, storageConfigured } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function CompliancePage({
  searchParams,
}: {
  searchParams: Promise<{ locationId?: string; saved?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const locations = await complianceLocations(user);
    const locationId = query.locationId && locations.some((row) => row.id === query.locationId) ? query.locationId : undefined;
    const manager = canManageCompliance(user.role);
    const [records, sanitary] = await Promise.all([
      listCompliance(user, locationId),
      sanitaryStaffSummary(user),
    ]);
    return (
      <AppShell user={user} active="compliance" crumb="Rokovi i atesti">
        <div className="eyebrow">ROKOVI I ATESTI</div>
        <h1 className="page-title">Zakonski i tehnički rokovi lokala</h1>
        <p className="lead">Elektro, plin, vatrogastvo, napa, DDD, zaštita na radu, vage, sanitarni dokumenti i dozvole.</p>
        {query.saved === "1" ? <div className="form-ok">Spremljeno.</div> : null}
        {storageConfigured() ? null : <div className="form-error">{STORAGE_MISSING_MESSAGE}</div>}
        <p className="lead">
          Sanitarne iskaznice zaposlenika ostaju u postojećem modulu.
          {canManageEmployees(user.role) ? <> <Link href="/employees">Otvori zaposlenike</Link> · <Link href="/documents?category=SANITARNA">sanitarne iskaznice</Link>.</> : null}
          {" "}Evidentirano iskaznica: {sanitary.total}. Istječe ili isteklo u 30 dana: {sanitary.expiring}.
        </p>
        <form className="inline-form" method="get">
          <select name="locationId" defaultValue={locationId ?? ""}>
            <option value="">Sve lokacije</option>
            {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
          <button className="primary" type="submit">Filtriraj</button>
        </form>
        {manager ? (
          <p>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a className="primary setup-link" href={`/api/compliance/export${locationId ? `?locationId=${locationId}` : ""}`}>Preuzmi Excel</a>
          </p>
        ) : null}
        {manager ? <ComplianceCreateForm locations={locations} defaultLocationId={locationId ?? locations[0]?.id ?? ""} /> : null}
        <div className="stack">
          {records.map((row) => (
            <article className={row.status === "EXPIRED" ? "panel overdue-row" : row.status === "VALID" ? "panel" : "panel low-row"} key={row.id}>
              <strong>{row.title}</strong>
              <p>{row.location.name} · {COMPLIANCE_CATEGORY_LABELS[row.category]}</p>
              <p>Pregled {formatHrDate(row.lastInspectionDate)} · vrijedi {row.validityMonths} mj. · istječe {formatHrDate(row.expiresAt)}</p>
              {row.providerName ? <p>{row.providerName}{row.providerPhone ? ` · ${row.providerPhone}` : ""}{row.providerEmail ? ` · ${row.providerEmail}` : ""}</p> : null}
              <span className={row.status === "EXPIRED" ? "tag bad" : row.status === "VALID" ? "tag ready" : "tag warn"}>{COMPLIANCE_STATUS_LABELS[row.status]}</span>
              {row.fileName && manager ? (
                <p>
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                  <a href={`/api/compliance/${row.id}/file`}>{row.fileName}</a>
                </p>
              ) : null}
              {manager ? <ComplianceRenewForm id={row.id} validityMonths={row.validityMonths} /> : null}
              {manager ? <ComplianceDeleteButton id={row.id} /> : null}
            </article>
          ))}
          {records.length === 0 ? <p className="empty-note">Nema unesenih atesta za odabrani opseg.</p> : null}
        </div>
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Tablice rokova još nisu u bazi." body="Primijenite migraciju 20261219220000_haccp_compliance." />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("compliance", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Registar rokova treba PostgreSQL." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
