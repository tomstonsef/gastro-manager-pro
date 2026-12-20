import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SlinavciCardActions } from "@/app/primke/SlinavciCardActions";
import { SlinavciUpload } from "@/app/primke/SlinavciUpload";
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
import { listSlinavci } from "@/lib/slinavci";
import {
  canManageSlinavci,
  groupSlinavacItems,
  isSlinavacStatus,
  pickDefaultSlinavacLocation,
  SLINAVAC_STATUS_FILTERS,
  slinavacStatusClass,
  slinavacStatusLabel,
  type SlinavacStatus,
} from "@/lib/slinavci-rules";
import { STORAGE_MISSING_MESSAGE, storageConfigured } from "@/lib/storage";

export const dynamic = "force-dynamic";

const RECEIPTS_MODULE_NAME = "Računi (izvan e-Računa)";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}): Promise<Metadata> {
  const query = await searchParams;
  return { title: query.tab === "slinavci" ? `${RECEIPTS_MODULE_NAME} · ZAP Manager` : "Primke · ZAP Manager" };
}

function statusClass(status: ReceiptStatus) {
  if (status === "APPROVED" || status === "BOOKED") return "tag ready";
  if (status === "REJECTED") return "tag bad";
  if (status === "PENDING_APPROVAL") return "tag warn";
  return "tag";
}

function when(value: string) {
  return new Intl.DateTimeFormat("hr-HR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Zagreb" }).format(new Date(value));
}

function receiptDay(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("hr-HR", { dateStyle: "short", timeZone: "UTC" }).format(new Date(value));
}

export default async function PrimkePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; location?: string; supplier?: string; q?: string; error?: string; tab?: string; slinavacStatus?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const canSeeSlinavci = canManageSlinavci(user.role);
    const tab = canSeeSlinavci && query.tab === "slinavci" ? "slinavci" : "primke";
    const status = RECEIPT_STATUSES.includes(query.status as ReceiptStatus) ? (query.status as ReceiptStatus) : undefined;
    const slinavacStatus = isSlinavacStatus(query.slinavacStatus) ? query.slinavacStatus : undefined;
    const today = zagrebDay(new Date());
    const [receipts, summary, locations, suppliers] = await Promise.all([
      listReceipts(user, { status, locationId: query.location || undefined, supplierId: query.supplier || undefined, q: query.q }),
      receiptSummary(user, today),
      locationsFor(user),
      listSuppliers(user),
    ]);
    let slinavci: Awaited<ReturnType<typeof listSlinavci>> = [];
    let slinavciMissing = false;
    if (tab === "slinavci") {
      try {
        slinavci = await listSlinavci(user, slinavacStatus);
      } catch (error) {
        if (isMissingRelation(error)) slinavciMissing = true;
        else throw error;
      }
    }
    const defaultLocation = pickDefaultSlinavacLocation(locations);
    return (
      <AppShell user={user} active={tab === "slinavci" ? "slinavci" : "primke"} crumb={tab === "slinavci" ? RECEIPTS_MODULE_NAME : "Primke"}>
        {canSeeSlinavci ? (
          <nav className="subnav primke-tabs" aria-label="Primke i računi izvan e-Računa">
            <Link className={tab === "primke" ? "active" : undefined} href="/primke">Primke</Link>
            <Link className={tab === "slinavci" ? "active" : undefined} href="/primke?tab=slinavci">
              <span className="nav-label-full">{RECEIPTS_MODULE_NAME}</span>
              <span className="nav-label-short">Računi</span>
            </Link>
          </nav>
        ) : null}
        {tab === "slinavci" ? (
          <>
            <div className="primke-heading">
              <div>
                <div className="eyebrow">RAČUNI · IZVAN E-RAČUNA</div>
                <h1 className="page-title">{RECEIPTS_MODULE_NAME}</h1>
                <p className="lead">Svi računi koji nisu e-Računi (papirnati, gotovinski, R1 i ostali računi). Nakon učitavanja sken ide asistentu za nacrt u Remarisu.</p>
              </div>
            </div>
            {query.error ? <div className="form-error">{query.error}</div> : null}
            {slinavciMissing ? (
              <div className="form-error">Modul {RECEIPTS_MODULE_NAME} čeka bazu. Primijenite migraciju 20261219180000_retail_receipts ili ručni SQL prisma/manual/20261219180000_retail_receipts.sql.</div>
            ) : (
              <>
                {storageConfigured() ? null : <div className="form-error">{STORAGE_MISSING_MESSAGE}</div>}
                <SlinavciUpload locations={locations} defaultLocationId={defaultLocation?.id ?? ""} enabled={storageConfigured()} />
                <form className="inline-form primke-filters slinavac-filters" method="get">
                  <input type="hidden" name="tab" value="slinavci" />
                  <select name="slinavacStatus" defaultValue={slinavacStatus ?? ""}>
                    {SLINAVAC_STATUS_FILTERS.map((filter) => (
                      <option key={filter.label} value={filter.value}>{filter.label}</option>
                    ))}
                  </select>
                  <button className="primary" type="submit">Filtriraj</button>
                </form>
                {slinavci.length === 0 ? <p className="empty-note">Nema računa za ovaj prikaz.</p> : (
                  <div className="slinavac-list">
                    {slinavci.map((receipt) => {
                      const groups = groupSlinavacItems(receipt.items);
                      const image = receipt.mimeType.startsWith("image/");
                      return (
                        <article className="panel slinavac-card" key={receipt.id}>
                          <div className="slinavac-card-head">
                            <div>
                              <strong>{receipt.fileName}</strong>
                              <span>{when(receipt.createdAt)}{receipt.locationName ? ` · ${receipt.locationName}` : ""}{receipt.uploadedByName ? ` · ${receipt.uploadedByName}` : ""}</span>
                            </div>
                            <span className={slinavacStatusClass(receipt.status as SlinavacStatus)}>
                              {slinavacStatusLabel(receipt.status as SlinavacStatus, receipt.remarisDocNumber, receipt.reviewNote)}
                            </span>
                          </div>
                          <div className="slinavac-scan">
                            {image ? (
                              // Authenticated scan preview; next/image cannot attach the session cookie to this API route.
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={`/api/slinavci/${receipt.id}/file`} alt={`Sken ${receipt.fileName}`} />
                            ) : (
                              <a href={`/api/slinavci/${receipt.id}/file`} target="_blank" rel="noreferrer">Otvori PDF sken</a>
                            )}
                          </div>
                          <dl className="slinavac-meta">
                            <div><dt>Dobavljač</dt><dd>{receipt.supplierName || "—"}</dd></div>
                            <div><dt>Broj računa</dt><dd>{receipt.invoiceNumber || "—"}</dd></div>
                            <div><dt>Datum računa</dt><dd>{receiptDay(receipt.receiptDate)}</dd></div>
                            <div><dt>Način plaćanja</dt><dd>{receipt.paymentMethod || "—"}</dd></div>
                            <div><dt>R-1 provjera</dt><dd>{receipt.isR1Verified === null ? "—" : receipt.isR1Verified ? "R-1 u redu" : "Nije R-1"}</dd></div>
                            <div><dt>Neto</dt><dd>{receipt.netAmount === null ? "—" : formatEur(receipt.netAmount)}</dd></div>
                            <div><dt>PDV</dt><dd>{receipt.vatAmount === null ? "—" : formatEur(receipt.vatAmount)}</dd></div>
                            <div><dt>Brutto</dt><dd>{receipt.grossAmount === null ? "—" : formatEur(receipt.grossAmount)}</dd></div>
                            <div><dt>Remaris Br.</dt><dd>{receipt.remarisDocNumber || "—"}</dd></div>
                          </dl>
                          {receipt.reviewNote ? <p className="lead">Provjera: {receipt.reviewNote}</p> : null}
                          {groups.length > 0 ? groups.map((group) => (
                            <section className="primke-group" key={group.group}>
                              <h2>{group.group}</h2>
                              <div className="table-wrap">
                                <table className="data-table">
                                  <thead><tr><th>Stavka</th><th>Količina</th><th>Neto</th><th>PDV</th><th>Brutto</th></tr></thead>
                                  <tbody>
                                    {group.items.map((item, index) => (
                                      <tr key={`${receipt.id}-${group.group}-${index}`}>
                                        <td>{item.remarisArticle || item.rawName}<span>{item.rawName}</span></td>
                                        <td>{item.quantity === null ? "—" : item.quantity.toLocaleString("hr-HR")} {item.unit ?? ""}</td>
                                        <td>{item.netTotal === null ? "—" : formatEur(item.netTotal)}</td>
                                        <td>{item.vatAmount === null ? "—" : formatEur(item.vatAmount)}</td>
                                        <td>{item.grossTotal === null ? "—" : formatEur(item.grossTotal)}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </section>
                          )) : <p className="empty-note">Stavke će se prikazati nakon unosa nacrta.</p>}
                          <SlinavciCardActions
                            id={receipt.id}
                            status={receipt.status as SlinavacStatus}
                            remarisDocNumber={receipt.remarisDocNumber}
                            reviewNote={receipt.reviewNote}
                          />
                        </article>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <>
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
          </>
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
