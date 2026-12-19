import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { listSuppliers } from "@/lib/inventory";
import { locationsFor } from "@/lib/ops";
import { zagrebDay } from "@/lib/ops-rules";
import { canCreateGoodsReceipt } from "@/lib/permissions";
import { listReceipts, receiptSummary } from "@/lib/primke";
import { RECEIPT_STATUSES, RECEIPT_STATUS_LABELS, formatEur, type ReceiptStatus } from "@/lib/primke-rules";

export const dynamic = "force-dynamic";

function statusClass(status: ReceiptStatus) {
  if (status === "APPROVED" || status === "BOOKED") return "tag ready";
  if (status === "REJECTED") return "tag bad";
  if (status === "PENDING_APPROVAL") return "tag warn";
  return "tag";
}

export default async function PrimkePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; location?: string; supplier?: string; q?: string; error?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const status = RECEIPT_STATUSES.includes(query.status as ReceiptStatus) ? (query.status as ReceiptStatus) : undefined;
    const today = zagrebDay(new Date());
    const [receipts, summary, locations, suppliers] = await Promise.all([
      listReceipts(user, { status, locationId: query.location || undefined, supplierId: query.supplier || undefined, q: query.q }),
      receiptSummary(user, today),
      locationsFor(user),
      listSuppliers(user),
    ]);
    return (
      <AppShell user={user} active="primke" crumb="Primke">
        <div className="primke-heading">
          <div>
            <div className="eyebrow">SKLADIŠTE · ZAPRIMANJE</div>
            <h1 className="page-title">Primke</h1>
            <p className="lead">Roba ulazi na skladište tek nakon odobrenja vlasnika ili voditelja.</p>
          </div>
          {canCreateGoodsReceipt(user.role) ? <Link className="primary primke-new" href="/primke/new">Nova primka</Link> : null}
        </div>
        {query.error ? <div className="form-error">{query.error}</div> : null}
        <div className="stats primke-kpis">
          <div className="stat"><span>ČEKA ODOBRENJE</span><strong>{summary.pending.toLocaleString("hr-HR")}</strong><small>Primke poslane vlasniku ili voditelju</small></div>
          <div className="stat"><span>ODOBRENO ZA UNOS</span><strong>{summary.approved.toLocaleString("hr-HR")}</strong><small>Spremno za unos na skladište</small></div>
          <div className="stat"><span>UNESENO OVAJ MJESEC</span><strong>{summary.bookedThisMonth.toLocaleString("hr-HR")}</strong><small>Proknjižene primke tekućeg mjeseca</small></div>
          <div className="stat"><span>UKUPNO € OVAJ MJESEC</span><strong>{formatEur(summary.monthGross)}</strong><small>Bruto iznos unesenih primki</small></div>
        </div>
        <form className="inline-form primke-filters" method="get">
          <select name="status" defaultValue={status ?? ""}>
            <option value="">Svi statusi</option>
            {RECEIPT_STATUSES.map((value) => <option key={value} value={value}>{RECEIPT_STATUS_LABELS[value]}</option>)}
          </select>
          <select name="location" defaultValue={query.location ?? ""}>
            <option value="">Sve lokacije</option>
            {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
          <select name="supplier" defaultValue={query.supplier ?? ""}>
            <option value="">Svi dobavljači</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select>
          <input name="q" defaultValue={query.q ?? ""} placeholder="Broj primke ili računa" />
          <button className="primary" type="submit">Filtriraj</button>
        </form>
        {receipts.length === 0 ? <p className="empty-note">Nema primki za ovaj prikaz.</p> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Primka</th><th>Dobavljač</th><th>Lokacija</th><th>Status</th><th>Bruto</th></tr></thead>
              <tbody>
                {receipts.map((receipt) => (
                  <tr key={receipt.id}>
                    <td>
                      <Link href={`/primke/${receipt.id}`}>{receipt.receiptNumber}</Link>
                      <span>{receipt.receiptDate.toISOString().slice(0, 10)}{receipt.invoiceNumber ? ` · ${receipt.invoiceNumber}` : ""}</span>
                    </td>
                    <td>{receipt.supplierLabel}</td>
                    <td>{receipt.location.name}</td>
                    <td><span className={statusClass(receipt.status as ReceiptStatus)}>{RECEIPT_STATUS_LABELS[receipt.status as ReceiptStatus]}</span></td>
                    <td>{formatEur(receipt.totalGrossNumber)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="PRIMKE" title="Modul primki čeka bazu." body="Primijenite migraciju 20261219153000_primke_module ili ručni SQL prisma/manual/20261219153000_primke_module.sql. Do tada se primke ne prikazuju." href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("primke", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Primke trebaju PostgreSQL i migraciju modula primki." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    throw error;
  }
}
