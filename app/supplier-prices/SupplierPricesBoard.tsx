"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { formatEur } from "@/lib/food-cost-rules";

type Board = Awaited<ReturnType<typeof import("@/lib/food-cost").loadSupplierPricesBoard>>;

export function SupplierPricesBoard({ board, article, supplier }: { board: Board; article: string; supplier: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");

  async function onImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/purchase-lines/import", { method: "POST", body: form });
    const payload = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(payload.error || "Uvoz nije uspio.");
      return;
    }
    setResult(`Uvezeno ${payload.upserted} stavki primki. Cijene su bez PDV-a.`);
    router.refresh();
  }

  async function toggleGeneric(id: string | null, name: string, next: boolean) {
    if (!id) {
      setError("Artikl još nema zapis namirnice. Otvorite Recepture i spremite namirnicu.");
      return;
    }
    setBusy(true);
    setError("");
    const response = await fetch(`/api/ingredients/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, genericArticle: next }),
    });
    const payload = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(payload.error || "Spremanje nije uspjelo.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="wolt-page">
      <div className="eyebrow">CIJENE DOBAVLJAČA</div>
      <div className="wolt-heading">
        <div>
          <h1 className="page-title">Praćenje cijena dobavljača</h1>
          <p className="lead">Upozorenje uspoređuje zadnju cijenu s medijanom prethodnih 90 dana, bez PDV-a. Opći/generički artikli poput „povrće kg” zadano su isključeni jer pod istim nazivom miješaju različitu robu. Poredak je po EUR učinku: razlika cijene × količina u 90 dana.</p>
        </div>
        <div className="wolt-heading-actions">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="primary setup-link" href="/api/supplier-prices/export">Izvoz u Excel (.xlsx)</a>
        </div>
      </div>
      {error ? <div className="form-error">{error}</div> : null}
      {result ? <p className="lead">{result}</p> : null}
      <form className="inline-form wolt-filters" method="get">
        <label>Artikl<input name="article" defaultValue={article} /></label>
        <label>Dobavljač<input name="supplier" defaultValue={supplier} /></label>
        <label className="weekly-check"><input type="checkbox" name="generic" value="1" defaultChecked={board.showGeneric} /> Prikaži generičke artikle</label>
        <button className="primary" type="submit">Prikaži</button>
      </form>
      {board.canImport ? (
        <form className="employee-form" onSubmit={onImport}>
          <label>Excel stavki primki<input type="file" name="file" accept=".xlsx,.csv" required /></label>
          <button className="primary" type="submit" disabled={busy}>Uvezi stavke</button>
        </form>
      ) : null}
      <h2 className="wolt-section">Upozorenja ({board.alerts.length})</h2>
      {board.alerts.length === 0 ? <p className="empty-note">Nema skokova cijene iznad praga.</p> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Datum</th><th>Artikl</th><th>Dobavljač</th><th>Medijan 90 dana</th><th>Zadnja</th><th>Promjena</th><th>Količina 90 dana</th><th>Učinak bez PDV-a</th></tr></thead>
            <tbody>
              {board.alerts.map((row) => (
                <tr key={`${row.articleName}-${row.supplierName}-${row.date}`}>
                  <td>{row.date}</td>
                  <td>{row.articleName}{row.genericArticle ? <span>Opći/generički artikl</span> : null}</td>
                  <td>{row.supplierName}</td>
                  <td>{formatEur(row.previous)}</td>
                  <td>{formatEur(row.current)}</td>
                  <td>{row.changePct} %</td>
                  <td>{row.recentQuantity}</td>
                  <td>{formatEur(row.impactEur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2 className="wolt-section">Opći / generički artikli</h2>
      <p className="lead">Automatski se označe kategorijski nazivi i artikli s velikim rasponom cijena. Oznaku možete ručno promijeniti.</p>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Artikl</th><th>Oznaka</th><th></th></tr></thead>
          <tbody>
            {board.articles.map((row) => (
              <tr key={row.articleName}>
                <td>{row.articleName}</td>
                <td>{row.genericArticle ? "Opći/generički artikl" : "Specifičan artikl"}</td>
                <td>
                  <button className="text-button" type="button" disabled={busy} onClick={() => toggleGeneric(row.ingredientId, row.articleName, !row.genericArticle)}>
                    {row.genericArticle ? "Označi kao specifičan" : "Označi kao generički"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 className="wolt-section">Isti artikl kod više dobavljača</h2>
      {board.comparisons.length === 0 ? <p className="empty-note">Nema artikala s više dobavljača u ovom filtru.</p> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Artikl</th><th>Dobavljači i zadnje cijene bez PDV-a</th></tr></thead>
            <tbody>
              {board.comparisons.map((row) => (
                <tr key={row.articleName}>
                  <td>{row.articleName}{row.genericArticle ? <span>Opći/generički artikl</span> : null}</td>
                  <td>{row.suppliers.map((item) => `${item.supplierName}: ${formatEur(item.lastPrice)}`).join(" · ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2 className="wolt-section">Povijest</h2>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Datum</th><th>Dokument</th><th>Dobavljač</th><th>Artikl</th><th>Cijena bez PDV-a</th><th>Količina</th><th>Ukupno bez PDV-a</th></tr></thead>
          <tbody>
            {board.lines.map((row) => (
              <tr key={row.id}>
                <td>{row.date}</td><td>{row.documentNumber}</td><td>{row.supplierName}</td><td>{row.articleName}</td>
                <td>{formatEur(row.unitPriceNet)}</td><td>{row.quantity}</td><td>{formatEur(row.lineTotalNet)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
