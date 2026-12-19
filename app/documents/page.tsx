import Link from "next/link";
import { redirect } from "next/navigation";
import { UploadForm } from "@/app/documents/DocumentForms";
import { AppShell } from "@/components/AppShell";
import { ExpiryAlerts } from "@/components/ExpiryAlerts";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { listSuppliers } from "@/lib/inventory";
import { canSetRestrictedDocuments } from "@/lib/document-access";
import { canDownloadEvidencijaZip } from "@/lib/evidencija-zip";
import { countEvidencijaWorkbooks, listDocuments, listExpiryAlerts, locationsFor, peopleForLocation } from "@/lib/ops";
import { DOCUMENT_LABELS, EMPLOYEE_DOCUMENT_PASSWORD_NOTICE, EXPIRY_WARNING_DAYS, expiryState, formatHrDate, RESTRICTED_DOCUMENT_LABEL } from "@/lib/ops-rules";
import { canManageEmployees } from "@/lib/permissions";
import { STORAGE_MISSING_MESSAGE, storageConfigured } from "@/lib/storage";
import type { DocumentCategory } from "@prisma/client";

export const dynamic = "force-dynamic";

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ q?: string; category?: string; expiring?: string }> }) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const category = query.category && query.category in DOCUMENT_LABELS ? query.category as DocumentCategory : undefined;
    const canZip = canDownloadEvidencijaZip(user.role);
    const [documents, alerts, evidencijaCount] = await Promise.all([
      listDocuments(user, { q: query.q, category, expiring: query.expiring === "1" }),
      listExpiryAlerts(user, EXPIRY_WARNING_DAYS),
      canZip ? countEvidencijaWorkbooks(user) : Promise.resolve(0),
    ]);
    const manager = canManageEmployees(user.role);
    const [locations, people, suppliers] = manager ? await Promise.all([locationsFor(user), peopleForLocation(user), listSuppliers(user)]) : [[], [], []];
    const storageReady = storageConfigured();
    return (
      <AppShell user={user} active="documents" crumb="Dokumentacija">
        <div className="eyebrow">DOKUMENTACIJA</div>
        <h1 className="page-title">Arhiva dokumenata</h1>
        <p className="lead">Ugovori, računi, atesti i sanitarne iskaznice. Datoteka nije obavezna ako bilježite samo rok. Preuzimanje ide kroz poslužitelj.</p>
        {user.role === "EMPLOYEE" ? <p className="lead">{EMPLOYEE_DOCUMENT_PASSWORD_NOTICE}</p> : null}
        <ExpiryAlerts alerts={alerts} />
        {storageReady ? null : <div className="form-error">{STORAGE_MISSING_MESSAGE}</div>}
        <form className="inline-form" method="get">
          <input name="q" defaultValue={query.q ?? ""} placeholder="Pretraga naziva" />
          <select name="category" defaultValue={query.category ?? ""}>
            <option value="">Sve kategorije</option>
            {Object.entries(DOCUMENT_LABELS).filter(([value]) => manager || value !== "EVIDENCIJA_RADA").map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <label className="check"><input type="checkbox" name="expiring" value="1" defaultChecked={query.expiring === "1"} /> Istječe u 30 dana ili je isteklo</label>
          <button className="primary" type="submit">Filtriraj</button>
        </form>
        {canZip && evidencijaCount > 0 ? (
          <p>
            {/* File download, not an app page. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a className="primary setup-link" href="/api/documents/evidencija-zip">
              Preuzmi sve Excel tablice ({evidencijaCount})
            </a>
          </p>
        ) : null}
        {manager ? <UploadForm locations={locations} people={people} suppliers={suppliers} enabled={storageReady} canRestrict={canSetRestrictedDocuments(user.role)} /> : null}
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Naziv</th><th>Kategorija</th><th>Veza</th><th>Rok</th></tr></thead>
            <tbody>
              {documents.map((document) => {
                const state = expiryState(document.expiresOn, new Date());
                return (
                  <tr key={document.id}>
                    <td>
                      <Link href={`/documents/${document.id}`}>{document.title}</Link>
                      {document.restrictedToOwnerManager ? <span className="tag">{RESTRICTED_DOCUMENT_LABEL}</span> : null}
                    </td>
                    <td>{DOCUMENT_LABELS[document.category]}</td>
                    <td>{document.user?.fullName ?? document.supplier?.name ?? document.location?.name ?? "Tvrtka"}</td>
                    <td className={state === "expired" ? "tag bad" : state === "soon" ? "tag warn" : undefined}>{state === "expired" ? "Isteklo" : state === "soon" ? "Uskoro istječe" : document.expiresOn ? formatHrDate(document.expiresOn) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("documents", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Dokumentacija treba migraciju faze 3." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
