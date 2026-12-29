"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { formatEur, formatIsoHr } from "@/lib/food-cost-rules";

type Board = Awaited<ReturnType<typeof import("@/lib/phase3").loadEInvoiceBoard>>;

const STATUS_LABEL: Record<string, string> = {
  NEW: "Novi",
  MATCHED_SPEND: "Već u potrošnji dobavljača",
  MATCHED_RECEIPT: "Već u primkama",
  DUPLICATE: "Već uvezen kao stavka nabave",
  IMPORTED: "Uvezen u cijene dobavljača",
};

export function EracunBoard({ board }: { board: Board }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    setOk("");
    const response = await fetch("/api/eracun/import", { method: "POST", body: data });
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(result.error || "Uvoz nije uspio.");
      return;
    }
    setOk(result.duplicate ? `Račun ${result.invoiceNumber} već postoji.` : `Uvezen račun ${result.invoiceNumber}.`);
    form.reset();
    router.refresh();
  }

  return (
    <div className="wolt-page">
      <div className="eyebrow">ERAČUN · UBL 2.1 / EN 16931</div>
      <h1 className="page-title">Uvoz zaprimljenih eRačuna</h1>
      <p className="lead">Samo učitavanje XML-a. Nema slanja ni fiskalizacije. Neto iznosi su bez PDV-a. Duplikati se uspoređuju s potrošnjom dobavljača, primkama i stavkama nabave.</p>
      {error ? <div className="form-error">{error}</div> : null}
      {ok ? <div className="form-ok">{ok}</div> : null}
      <form className="employee-form" onSubmit={onSubmit}>
        <label>XML eRačuna
          <input type="file" name="file" accept=".xml,text/xml,application/xml" required />
        </label>
        <button className="primary" type="submit" disabled={busy}>Uvezi eRačun</button>
      </form>
      <div className="table-wrap" style={{ marginTop: 24 }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Račun</th>
              <th>Dobavljač</th>
              <th>Datum</th>
              <th>Neto bez PDV-a</th>
              <th>PDV</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {board.invoices.map((invoice) => (
              <tr key={invoice.id}>
                <td>{invoice.invoiceNumber}<span>{invoice.documentType === "CREDIT_NOTE" ? "Odobrenje" : "Račun"} · {invoice.lineCount} stavki</span></td>
                <td>{invoice.supplierName}<span>{invoice.supplierOib || "bez OIB-a"}</span></td>
                <td>{formatIsoHr(invoice.issueDate)}</td>
                <td>{formatEur(invoice.netAmount)}</td>
                <td>{formatEur(invoice.vatAmount)}<span>{invoice.vatSplits.map((split) => `${split.vatRatePct} %`).join(", ")}</span></td>
                <td>{STATUS_LABEL[invoice.matchStatus] ?? invoice.matchStatus}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
