"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatEur } from "@/lib/phase2-rules";
import { PURCHASE_ORDER_STATUS_LABELS, type PurchaseOrderStatusName } from "@/lib/purchase-order-rules";

type Board = Awaited<ReturnType<typeof import("@/lib/purchase-orders").loadOrderSuggestions>>;
type Order = ReturnType<typeof import("@/lib/purchase-orders").serializeOrder>;

export function OrdersBoard({ board, orders, locationId }: { board: Board; orders: Order[]; locationId: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(url: string, body: unknown) {
    setBusy(true);
    setError("");
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(result.error || "Radnja nije uspjela.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="wolt-page">
      <div className="eyebrow">NARUDŽBE</div>
      <h1 className="page-title">Prijedlog nabave i narudžbenice</h1>
      <p className="lead">Količina dolazi iz par/min zalihe, trenutne zalihe i prognoze × recepture. Iznosi su bez PDV-a. Sustav nikad ne šalje narudžbu dobavljaču sam: nakon odobrenja možete preuzeti PDF ili označiti da ste je ručno poslali.</p>
      <form className="inline-form wolt-filters" method="get">
        <label>Objekt
          <select name="location" defaultValue={locationId}>
            <option value="">Svi objekti</option>
            {board.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
        </label>
        <button className="primary" type="submit">Prikaži</button>
      </form>
      <p className="lead">Horizont potrošnje: {board.horizonDays} dana.</p>
      {error ? <div className="form-error">{error}</div> : null}
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Artikl</th><th>Dobavljač</th><th>Zaliha</th><th>Prijedlog</th><th>Bez PDV-a</th></tr></thead>
          <tbody>
            {board.suggestions.map((row) => (
              <tr key={row.inventoryItemId}>
                <td>{row.name}<span>{row.locationName} · {row.reason}</span></td>
                <td>{row.supplierName}</td>
                <td>{row.onHand.toLocaleString("hr-HR")} {row.unit}<span>min {row.minQuantity.toLocaleString("hr-HR")} · par {row.parQuantity.toLocaleString("hr-HR")}</span></td>
                <td>{row.suggestedQty.toLocaleString("hr-HR")} {row.unit}<span>prognoza {row.forecastUse.toLocaleString("hr-HR")}</span></td>
                <td>{formatEur(row.lineNet)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {board.suggestions.length === 0 ? <p className="empty-note">Nema prijedloga. Zaliha pokriva minimum, par i prognoziranu potrošnju.</p> : (
        <p><button className="primary" type="button" disabled={busy} onClick={() => send("/api/orders", { locationId })}>Napravi nacrte po dobavljaču</button></p>
      )}
      <section className="history">
        <h2>Narudžbenice</h2>
        {orders.length === 0 ? <p className="empty-note">Još nema nacrta.</p> : (
          <ul>
            {orders.map((order) => (
              <li key={order.id}>
                <span>{order.orderNumber} · {order.supplierName} · {order.locationName} · {PURCHASE_ORDER_STATUS_LABELS[order.status as PurchaseOrderStatusName]} · {formatEur(order.totalNet)}</span>
                <span className="row-actions">
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                  <a className="text-button" href={`/api/orders/${order.id}/pdf`}>PDF</a>
                  {order.status === "DRAFT" ? <button className="text-button" type="button" onClick={() => send(`/api/orders/${order.id}`, { status: "PENDING_APPROVAL" })}>Pošalji na odobrenje</button> : null}
                  {order.status === "PENDING_APPROVAL" ? <button className="text-button" type="button" onClick={() => send(`/api/orders/${order.id}`, { status: "APPROVED" })}>Odobri</button> : null}
                  {order.status === "APPROVED" ? <button className="text-button" type="button" onClick={() => send(`/api/orders/${order.id}`, { status: "MANUALLY_SENT" })}>Označi ručno poslano</button> : null}
                  {order.status !== "CANCELLED" && order.status !== "MANUALLY_SENT" ? <button className="text-button" type="button" onClick={() => send(`/api/orders/${order.id}`, { status: "CANCELLED" })}>Otkaži</button> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
