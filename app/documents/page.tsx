import Link from "next/link";
import { redirect } from "next/navigation";
import { UploadForm } from "@/app/documents/DocumentForms";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { listDocuments, locationsFor, peopleForLocation } from "@/lib/ops";
import { DOCUMENT_LABELS, expiryState } from "@/lib/ops-rules";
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
    const documents = await listDocuments(user, { q: query.q, category, expiring: query.expiring === "1" });
    const manager = canManageEmployees(user.role);
    const [locations, people] = manager ? await Promise.all([locationsFor(user), peopleForLocation(user)]) : [[], []];
    const storageReady = storageConfigured();
    return (
      <AppShell user={user} active="documents" crumb="Dokumentacija">
        <div className="eyebrow">DOKUMENTACIJA</div>
        <h1 className="page-title">Arhiva dokumenata</h1>
        <p className="lead">PDF i fotografije zaposlenika ili lokacija. Preuzimanje ide kroz poslužitelj, datoteke nisu javne.</p>
        {storageReady ? null : <div className="form-error">{STORAGE_MISSING_MESSAGE}</div>}
        <form className="inline-form" method="get">
          <input name="q" defaultValue={query.q ?? ""} placeholder="Pretraga naziva" />
          <select name="category" defaultValue={query.category ?? ""}>
            <option value="">Sve kategorije</option>
            {Object.entries(DOCUMENT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <label className="check"><input type="checkbox" name="expiring" value="1" defaultChecked={query.expiring === "1"} /> Istječe u 30 dana ili je isteklo</label>
          <button className="primary" type="submit">Filtriraj</button>
        </form>
        {manager ? <UploadForm locations={locations} people={people} enabled={storageReady} /> : null}
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Naziv</th><th>Kategorija</th><th>Veza</th><th>Rok</th></tr></thead>
            <tbody>
              {documents.map((document) => {
                const state = expiryState(document.expiresOn, new Date());
                return (
                  <tr key={document.id}>
                    <td><Link href={`/documents/${document.id}`}>{document.title}</Link></td>
                    <td>{DOCUMENT_LABELS[document.category]}</td>
                    <td>{document.user?.fullName ?? document.location?.name ?? "Tvrtka"}</td>
                    <td>{state === "expired" ? "Isteklo" : state === "soon" ? "Uskoro istječe" : document.expiresOn ? document.expiresOn.toISOString().slice(0, 10) : "—"}</td>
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
