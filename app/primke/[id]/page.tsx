import Link from "next/link";
import { redirect } from "next/navigation";
import { approveReceiptAction, bookReceiptAction, rejectReceiptAction, submitReceiptAction } from "@/app/primke/actions";
import { PrimkeForm } from "@/app/primke/PrimkeForm";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { formatDateOnly } from "@/lib/employee-input";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { listSuppliers } from "@/lib/inventory";
import { locationsFor } from "@/lib/ops";
import { zagrebDay } from "@/lib/ops-rules";
import { canApproveGoodsReceipt, canBookGoodsReceipt, canCreateGoodsReceipt } from "@/lib/permissions";
import { getReceipt, listReceiptDocuments, listReceiptInventoryItems } from "@/lib/primke";
import { RECEIPT_STATUS_LABELS, canEditGoodsReceipt, employeeCanEditReceipt, formatEur, type ReceiptStatus } from "@/lib/primke-rules";

export const dynamic = "force-dynamic";

function statusClass(status: ReceiptStatus) {
  if (status === "APPROVED" || status === "BOOKED") return "tag ready";
  if (status === "REJECTED") return "tag bad";
  if (status === "PENDING_APPROVAL") return "tag warn";
  return "tag";
}

function when(value: Date | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("hr-HR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Zagreb" }).format(value);
}

export default async function PrimkaDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const receipt = await getReceipt(user, id);
    if (!receipt) {
      return <StatusCard eyebrow="PRIMKE" title="Primka nije pronađena." body="Provjerite poveznicu ili se vratite na popis." href="/primke" action="Natrag" />;
    }
    const status = receipt.status as ReceiptStatus;
    const editable =
      canEditGoodsReceipt(status) &&
      canCreateGoodsReceipt(user.role) &&
      (user.role !== "EMPLOYEE" || employeeCanEditReceipt(user.id, { createdById: receipt.createdById, status }));
    const [locations, suppliers, items, documents] = editable
      ? await Promise.all([locationsFor(user), listSuppliers(user), listReceiptInventoryItems(user), listReceiptDocuments(user)])
      : [[], [], [], []];
    const grouped = new Map<string, typeof receipt.items>();
    for (const item of receipt.items) {
      const key = item.category?.trim() || "Bez Remaris grupe";
      grouped.set(key, [...(grouped.get(key) ?? []), item]);
    }
    return (
      <AppShell user={user} active="primke" crumb={receipt.receiptNumber}>
        <div className="primke-heading">
          <div>
            <div className="eyebrow">PRIMKA</div>
            <h1 className="page-title">{receipt.receiptNumber}</h1>
            <p className="lead">{receipt.location.name} · {receipt.supplierLabel} · {formatDateOnly(receipt.receiptDate)}</p>
          </div>
          <span className={statusClass(status)}>{RECEIPT_STATUS_LABELS[status]}</span>
        </div>
        {query.error ? <div className="form-error">{query.error}</div> : null}
        <p className="lead"><Link href="/primke">Natrag na popis primki</Link></p>
        <div className="stats primke-kpis">
          <div className="stat"><span>NETO</span><strong>{formatEur(receipt.totalNetNumber)}</strong><small>Bez PDV-a</small></div>
          <div className="stat"><span>PDV</span><strong>{formatEur(receipt.totalVatNumber)}</strong><small>Zbroj stavki</small></div>
          <div className="stat"><span>BRUTO</span><strong>{formatEur(receipt.totalGrossNumber)}</strong><small>Za platiti</small></div>
        </div>
        <div className="panel primke-meta">
          <p><strong>Račun:</strong> {receipt.invoiceNumber || "—"}{receipt.invoiceDate ? ` · ${formatDateOnly(receipt.invoiceDate)}` : ""}</p>
          <p><strong>Dokument:</strong> {receipt.document ? <Link href={`/documents/${receipt.document.id}`}>{receipt.document.title}</Link> : "Nije priložen"}</p>
          {receipt.notes ? <p><strong>Bilješka:</strong> {receipt.notes}</p> : null}
          {receipt.rejectionReason ? <p><strong>Razlog odbijanja:</strong> {receipt.rejectionReason}</p> : null}
        </div>
        {[...grouped.entries()].map(([group, lines]) => (
          <section className="primke-group" key={group}>
            <h2>{group}</h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Artikl</th><th>Količina</th><th>Cijena</th><th>PDV</th><th>Bruto</th></tr></thead>
                <tbody>
                  {lines.map((line) => (
                    <tr key={line.id}>
                      <td>{line.itemName}<span>{line.inventoryItem ? `Skladište: ${line.inventoryItem.name}` : "Nije povezano sa skladištem"}</span></td>
                      <td>{line.quantityNumber.toLocaleString("hr-HR")} {line.unit}</td>
                      <td>{formatEur(line.unitPriceNumber)}</td>
                      <td>{line.vatRateNumber.toLocaleString("hr-HR")} %</td>
                      <td>{formatEur(line.lineGrossNumber)}<span>Neto {formatEur(line.lineNetNumber)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
        <section className="history">
          <h2>Tijek odobrenja</h2>
          <ul>
            <li><strong>Kreirao</strong><span>{receipt.createdBy?.fullName ?? "—"}</span><time>{when(receipt.createdAt)}</time></li>
            <li><strong>Odobrio</strong><span>{receipt.approvedBy?.fullName ?? "—"}</span><time>{when(receipt.approvedAt)}</time></li>
            <li><strong>Odbio</strong><span>{receipt.rejectedBy?.fullName ?? "—"}</span><time>{when(receipt.rejectedAt)}</time></li>
            <li><strong>Unio na skladište</strong><span>{receipt.bookedBy?.fullName ?? "—"}</span><time>{when(receipt.bookedAt)}</time></li>
          </ul>
        </section>
        <div className="primke-actions">
          {(status === "DRAFT" || status === "REJECTED") && canCreateGoodsReceipt(user.role) ? (
            <form action={submitReceiptAction}>
              <input type="hidden" name="id" value={receipt.id} />
              <button className="primary" type="submit">Pošalji na odobrenje</button>
            </form>
          ) : null}
          {status === "PENDING_APPROVAL" && canApproveGoodsReceipt(user.role) ? (
            <form action={approveReceiptAction}>
              <input type="hidden" name="id" value={receipt.id} />
              <button className="primary" type="submit">Odobri primku</button>
            </form>
          ) : null}
          {status === "PENDING_APPROVAL" && canApproveGoodsReceipt(user.role) ? (
            <form className="primke-reject" action={rejectReceiptAction}>
              <input type="hidden" name="id" value={receipt.id} />
              <label>Razlog odbijanja<input name="rejectionReason" required minLength={3} maxLength={300} /></label>
              <button className="primary primke-danger" type="submit">Odbij primku</button>
            </form>
          ) : null}
          {status === "APPROVED" && canBookGoodsReceipt(user.role) ? (
            <form action={bookReceiptAction}>
              <input type="hidden" name="id" value={receipt.id} />
              <button className="primary" type="submit">Unesi na skladište</button>
            </form>
          ) : null}
          {status === "APPROVED" && !canBookGoodsReceipt(user.role) ? (
            <p className="empty-note">Primka je odobrena. Unos na skladište radi vlasnik, voditelj ili administrator.</p>
          ) : null}
          {status === "PENDING_APPROVAL" && !canApproveGoodsReceipt(user.role) ? (
            <p className="empty-note">Primka čeka odobrenje vlasnika ili voditelja.</p>
          ) : null}
        </div>
        {editable ? (
          <PrimkeForm
            today={zagrebDay(new Date())}
            locations={locations}
            suppliers={suppliers}
            items={items}
            documents={documents}
            defaultLocationId={receipt.locationId}
            receipt={{
              id: receipt.id,
              locationId: receipt.locationId,
              supplierId: receipt.supplierId,
              supplierName: receipt.supplierName,
              receiptDate: formatDateOnly(receipt.receiptDate),
              invoiceNumber: receipt.invoiceNumber,
              invoiceDate: formatDateOnly(receipt.invoiceDate),
              notes: receipt.notes,
              documentId: receipt.documentId,
              items: receipt.items.map((item) => ({
                itemName: item.itemName,
                inventoryItemId: item.inventoryItemId,
                category: item.category,
                quantity: item.quantityNumber.toFixed(3),
                unit: item.unit,
                unitPrice: item.unitPriceNumber.toFixed(4).replace(/0+$/, "").replace(/\.$/, ""),
                vatRate: String(item.vatRateNumber),
              })),
            }}
          />
        ) : null}
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="PRIMKE" title="Modul primki čeka bazu." body="Primijenite migraciju 20261219153000_primke_module ili ručni SQL prisma/manual/20261219153000_primke_module.sql." href="/primke" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("primke/detail", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Primka treba PostgreSQL i migraciju modula primki." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    throw error;
  }
}
