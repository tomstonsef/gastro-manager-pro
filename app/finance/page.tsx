import Link from "next/link";
import { redirect } from "next/navigation";
import { deleteFinanceAction, markPaidAction, saveFinanceAction } from "@/app/finance/actions";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { financeBundle, FinanceError } from "@/lib/finance";
import { EXPENSE_CATEGORIES, FINANCE_CATEGORY_LABELS, INCOME_CATEGORIES, type FinanceKindName } from "@/lib/finance-rules";
import { listSuppliers } from "@/lib/inventory";
import { centsToEuros } from "@/lib/money";
import { listDocuments, locationsFor } from "@/lib/ops";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageFinance } from "@/lib/permissions";

export const dynamic = "force-dynamic";

function eur(cents: number) {
  const sign = cents < 0 ? "−" : "";
  return `${sign}${centsToEuros(Math.abs(cents))} EUR`;
}

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ month?: string; kind?: string; category?: string; status?: string; supplier?: string; q?: string; edit?: string; error?: string }> }) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageFinance(user.role)) {
      return <StatusCard eyebrow="FINANCIJE" title="Pristup nije dopušten." body="Financije vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const month = /^\d{4}-\d{2}$/.test(query.month ?? "") ? query.month! : zagrebDay(new Date()).slice(0, 7);
    const kind = query.kind === "INCOME" || query.kind === "EXPENSE" ? query.kind : undefined;
    const status = query.status === "unpaid" || query.status === "overdue" || query.status === "paid" ? query.status : undefined;
    const [bundle, locations, suppliers, documents] = await Promise.all([
      financeBundle(user, { month, kind, category: query.category, status, supplierId: query.supplier, q: query.q }),
      locationsFor(user),
      listSuppliers(user),
      listDocuments(user, {}),
    ]);
    const editing = query.edit ? bundle.entries.find((entry) => entry.id === query.edit) : undefined;
    const categories = kind === "INCOME" ? INCOME_CATEGORIES : kind === "EXPENSE" ? EXPENSE_CATEGORIES : [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES];
    return (
      <AppShell user={user} active="finance" crumb="Financije">
        <div className="eyebrow">FINANCIJE</div>
        <h1 className="page-title">Prihodi i troškovi</h1>
        <p className="lead">Knjiga je odvojena po tvrtki i lokaciji. Iznosi su u eurima.</p>
        {query.error ? <div className="form-error">{query.error}</div> : null}
        <form className="inline-form" method="get">
          <input type="month" name="month" defaultValue={month} />
          <select name="kind" defaultValue={kind ?? ""}>
            <option value="">Prihod i trošak</option>
            <option value="INCOME">Prihod</option>
            <option value="EXPENSE">Trošak</option>
          </select>
          <select name="category" defaultValue={query.category ?? ""}>
            <option value="">Sve kategorije</option>
            {categories.map((category) => <option key={category} value={category}>{FINANCE_CATEGORY_LABELS[category]}</option>)}
          </select>
          <select name="status" defaultValue={status ?? ""}>
            <option value="">Sve</option>
            <option value="unpaid">Neplaćeno</option>
            <option value="overdue">Dospjelo</option>
            <option value="paid">Plaćeno</option>
          </select>
          <select name="supplier" defaultValue={query.supplier ?? ""}>
            <option value="">Svi dobavljači</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select>
          <input name="q" defaultValue={query.q ?? ""} placeholder="Naziv ili račun" />
          <button className="primary" type="submit">Filtriraj</button>
        </form>
        <p className="lead"><Link href={`/api/finance/export?month=${month}`}>Izvoz CSV</Link></p>
        <div className="stats">
          <div className="stat"><span>UKUPNI PRIHODI</span><strong>{eur(bundle.summary.income)}</strong><small>Odabrani mjesec</small></div>
          <div className="stat"><span>UKUPNI TROŠKOVI</span><strong>{eur(bundle.summary.expense)}</strong><small>Odabrani mjesec</small></div>
          <div className="stat"><span>NETO REZULTAT</span><strong>{eur(bundle.summary.net)}</strong><small>Prihodi minus troškovi</small></div>
          <div className="stat"><span>NEPLAĆENI RAČUNI</span><strong>{bundle.summary.unpaidCount}</strong><small>{eur(bundle.summary.unpaidTotal)}</small></div>
          <div className="stat"><span>DOSPJELI NEPLAĆENI</span><strong>{bundle.summary.overdueCount}</strong><small>{eur(bundle.summary.overdueTotal)}</small></div>
        </div>
        <h2 className="page-title">Kategorije mjeseca</h2>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Kategorija</th><th>Iznos</th></tr></thead>
            <tbody>
              {Object.entries(bundle.summary.byCategory).map(([category, amount]) => (
                <tr key={category}><td>{FINANCE_CATEGORY_LABELS[category] ?? category}</td><td>{eur(amount)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {bundle.entries.length === 0 ? <p className="empty-note">Nema unosa za ovaj prikaz.</p> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Datum</th><th>Naziv</th><th>Kategorija</th><th>Iznos</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {bundle.entries.map((entry) => (
                  <tr key={entry.id} className={entry.overdue ? "overdue-row" : undefined}>
                    <td>{entry.occurredIso.split("-").reverse().join(".")}{entry.dueIso ? <span>Dospijeće {entry.dueIso.split("-").reverse().join(".")}</span> : null}</td>
                    <td><Link href={`/finance?month=${month}&edit=${entry.id}`}>{entry.title}</Link><span>{entry.location.name}{entry.supplier ? ` · ${entry.supplier.name}` : ""}{entry.invoiceNumber ? ` · ${entry.invoiceNumber}` : ""}</span></td>
                    <td>{entry.kind === "INCOME" ? "Prihod" : "Trošak"} · {FINANCE_CATEGORY_LABELS[entry.category]}</td>
                    <td>{eur(entry.kind === "EXPENSE" ? -entry.amountCents : entry.amountCents)}</td>
                    <td>{entry.paymentStatus === "PAID" ? "Plaćeno" : entry.overdue ? "Dospjelo" : "Neplaćeno"}</td>
                    <td>
                      {entry.paymentStatus === "UNPAID" ? (
                        <form action={markPaidAction}><input type="hidden" name="id" value={entry.id} /><input type="hidden" name="month" value={month} /><button className="text-button" type="submit">Označi plaćeno</button></form>
                      ) : null}
                      <form action={deleteFinanceAction}><input type="hidden" name="id" value={entry.id} /><input type="hidden" name="month" value={month} /><button className="text-button" type="submit">Obriši</button></form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <form className="employee-form" action={saveFinanceAction}>
          <h2>{editing ? "Uredi unos" : "Novi unos"}</h2>
          <input type="hidden" name="month" value={month} />
          {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
          <label>Naziv<input name="title" required minLength={2} maxLength={140} defaultValue={editing?.title ?? ""} /></label>
          <label>Vrsta
            <select name="kind" defaultValue={editing?.kind ?? "EXPENSE"}>
              <option value="EXPENSE">Trošak</option>
              <option value="INCOME">Prihod</option>
            </select>
          </label>
          <label>Kategorija
            <select name="category" defaultValue={editing?.category ?? "DOBAVLJACI"}>
              <optgroup label="Troškovi">{EXPENSE_CATEGORIES.map((category) => <option key={category} value={category}>{FINANCE_CATEGORY_LABELS[category]}</option>)}</optgroup>
              <optgroup label="Prihodi">{INCOME_CATEGORIES.map((category) => <option key={category} value={category}>{FINANCE_CATEGORY_LABELS[category]}</option>)}</optgroup>
            </select>
          </label>
          <label>Datum<input type="date" name="occurredAt" required defaultValue={editing?.occurredIso ?? zagrebDay(new Date())} /></label>
          <label>Dospijeće <span className="optional">neobavezno</span><input type="date" name="dueDate" defaultValue={editing?.dueIso ?? ""} /></label>
          <label>Iznos (EUR)<input name="amount" required inputMode="decimal" defaultValue={editing ? centsToEuros(editing.amountCents) : ""} /></label>
          <label>Status
            <select name="paymentStatus" defaultValue={editing?.paymentStatus ?? "UNPAID"}>
              <option value="UNPAID">Neplaćeno</option>
              <option value="PAID">Plaćeno</option>
            </select>
          </label>
          <label>Broj računa<input name="invoiceNumber" maxLength={80} defaultValue={editing?.invoiceNumber ?? ""} /></label>
          <label>Lokacija
            <select name="locationId" required defaultValue={editing?.locationId ?? locations[0]?.id ?? ""}>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
          </label>
          <label>Dobavljač
            <select name="supplierId" defaultValue={editing?.supplierId ?? ""}><option value="">Nije odabran</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select>
          </label>
          <label>Povezani dokument
            <select name="documentId" defaultValue={editing?.documentId ?? ""}><option value="">Nije odabran</option>{documents.map((document) => <option key={document.id} value={document.id}>{document.title}</option>)}</select>
          </label>
          <label>Bilješka<textarea name="notes" maxLength={500} defaultValue={editing?.notes ?? ""} /></label>
          <button className="primary setup-submit" type="submit">{editing ? "Spremi izmjene" : "Spremi unos"}</button>
        </form>
      </AppShell>
    );
  } catch (error) {
    if (error instanceof FinanceError) return <StatusCard eyebrow="FINANCIJE" title="Unos nije moguć." body={error.message} href="/finance" action="Natrag" />;
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("finance", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Financije trebaju migraciju faze 5." />;
    }
    if (isAuthSecretError(error)) return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    throw error;
  }
}
