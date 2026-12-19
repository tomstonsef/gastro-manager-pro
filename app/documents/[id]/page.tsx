import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { updateDocumentAction } from "@/app/documents/actions";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { canSetRestrictedDocuments } from "@/lib/document-access";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { listSuppliers } from "@/lib/inventory";
import { getDocument } from "@/lib/ops";
import { DOCUMENT_LABELS, EMPLOYEE_DOCUMENT_PASSWORD_NOTICE, RESTRICTED_DOCUMENT_LABEL } from "@/lib/ops-rules";
import { canManageEmployees } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function DocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const document = await getDocument(user, id);
    if (!document) notFound();
    const suppliers = canManageEmployees(user.role) ? await listSuppliers(user) : [];
    return (
      <AppShell user={user} active="documents" crumb={document.title}>
        <p className="lead"><Link href="/documents">Natrag na arhivu</Link></p>
        <h1 className="page-title">{document.title}</h1>
        <p className="lead">{DOCUMENT_LABELS[document.category]} · {document.user?.fullName ?? document.supplier?.name ?? document.location?.name ?? "Tvrtka"}</p>
        {document.restrictedToOwnerManager ? <p><span className="tag">{RESTRICTED_DOCUMENT_LABEL}</span></p> : null}
        {user.role === "EMPLOYEE" ? <p className="lead">{EMPLOYEE_DOCUMENT_PASSWORD_NOTICE}</p> : null}
        {document.documentNumber ? <p className="lead">Broj: {document.documentNumber}</p> : null}
        {document.storagePath ? <p><a className="primary setup-link" href={`/api/documents/${document.id}`}>Preuzmi datoteku</a></p> : <p className="empty-note">Nema prenesene datoteke.</p>}
        {error ? <div className="form-error">{error}</div> : null}
        {canManageEmployees(user.role) ? (
          <form className="employee-form" action={updateDocumentAction}>
            <input type="hidden" name="id" value={document.id} />
            <label>Naziv<input name="title" required minLength={2} defaultValue={document.title} /></label>
            <label>Kategorija
              <select name="category" defaultValue={document.category}>{Object.entries(DOCUMENT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
            </label>
            {canSetRestrictedDocuments(user.role) ? (
              <label className="check">
                <input type="hidden" name="restrictedToOwnerManager" value="0" />
                <input type="checkbox" name="restrictedToOwnerManager" value="1" defaultChecked={document.restrictedToOwnerManager} />
                {RESTRICTED_DOCUMENT_LABEL}
              </label>
            ) : null}
            <label>Broj dokumenta<input name="documentNumber" maxLength={80} defaultValue={document.documentNumber ?? ""} /></label>
            <label>Datum izdavanja<input type="date" name="issueDate" defaultValue={document.issueDate ? document.issueDate.toISOString().slice(0, 10) : ""} /></label>
            <label>Rok valjanosti<input type="date" name="expiresOn" defaultValue={document.expiresOn ? document.expiresOn.toISOString().slice(0, 10) : ""} /></label>
            <label>Dobavljač
              <select name="supplierId" defaultValue={document.supplierId ?? ""}><option value="">Nije vezano</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select>
            </label>
            <label>Bilješka<textarea name="notes" maxLength={500} defaultValue={document.notes ?? ""} /></label>
            <button className="primary setup-submit" type="submit">Spremi podatke</button>
          </form>
        ) : null}
        <section className="history">
          <h2>Povijest izmjena</h2>
          <ul>
            {document.events.map((event) => <li key={event.id}><span>{event.summary}</span></li>)}
          </ul>
        </section>
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("documents/detail", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Dokument treba migraciju faze 3." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
