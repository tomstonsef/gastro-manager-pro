"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { formatEur } from "@/lib/food-cost-rules";

type Board = Awaited<ReturnType<typeof import("@/lib/food-cost").loadItemSalesBoard>>;

export function ItemSalesBoard({ board }: { board: Board }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");

  async function onImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/remaris/item-sales/import", { method: "POST", body: form });
    const payload = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(payload.error || "Uvoz nije uspio.");
      return;
    }
    setResult(`Uvezeno ${payload.lines} stavki, ${payload.upserted} dnevnih zbrojeva, ${payload.articles} artikala.`);
    router.refresh();
  }

  async function onMap(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/item-sales/map", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        articleCode: String(form.get("articleCode") ?? ""),
        articleName: String(form.get("articleName") ?? ""),
        recipeId: String(form.get("recipeId") ?? ""),
      }),
    });
    const payload = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(payload.error || "Mapiranje nije uspjelo.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="wolt-page">
      <div className="eyebrow">PRODAJA ARTIKALA</div>
      <div className="wolt-heading">
        <div>
          <h1 className="page-title">Prodaja artikala</h1>
          <p className="lead">Remaris izvještaj stavki računa zbraja se po danu, lokalu, šifri artikla i načinu plaćanja. Neto je Ukupno neto, bez PDV-a. PDV, PNP i Ukupno račun ponavljaju cijeli račun i ne zbrajaju se. ZAP Gripe mapira se na Pogon.</p>
        </div>
        <div className="wolt-heading-actions">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="primary setup-link" href="/api/item-sales/export">Izvoz u Excel (.xlsx)</a>
        </div>
      </div>
      {error ? <div className="form-error">{error}</div> : null}
      {result ? <p className="lead">{result}</p> : null}
      {board.canImport ? (
        <form className="employee-form" onSubmit={onImport}>
          <label>Mjesečna datoteka (.xlsx)<input type="file" name="file" accept=".xlsx,.csv" required /></label>
          <label>Oznaka uvoza<input name="sourceRef" placeholder="2026-12" /></label>
          <label className="weekly-check"><input type="checkbox" name="replacePeriod" defaultChecked /> Zamijeni postojeću prodaju za dane i lokale iz datoteke</label>
          <button className="primary" type="submit" disabled={busy}>Uvezi stavke računa</button>
        </form>
      ) : <p className="lead">Uvoz rade vlasnik i administrator. JSON ide na POST /api/remaris/item-sales/import.</p>}
      <div className="stats wolt-finance-kpis">
        <div className="stat"><span>NETO PRODAJA</span><strong>{formatEur(board.totals.net)}</strong><small>bez PDV-a, zadnjih 500 zbrojeva</small></div>
        <div className="stat"><span>ARTIKLI</span><strong>{board.articles.length}</strong><small>automatski iz Remarisa</small></div>
      </div>
      <h2 className="wolt-section">Mapiranje na recepture</h2>
      <form className="employee-form" onSubmit={onMap}>
        <label>Šifra<input name="articleCode" required /></label>
        <label>Artikl<input name="articleName" /></label>
        <label>Receptura
          <select name="recipeId" defaultValue=""><option value="">Nije mapirano</option>{board.recipes.map((recipe) => <option key={recipe.id} value={recipe.id}>{recipe.name}</option>)}</select>
        </label>
        <button className="primary" type="submit" disabled={busy}>Spremi mapiranje</button>
      </form>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Šifra</th><th>Artikl</th><th>Grupa</th><th>PDV %</th><th>Zadnja neto cijena</th><th>Receptura</th></tr></thead>
          <tbody>
            {board.articles.map((article) => {
              const mapped = board.maps.find((row) => row.articleCode === article.code);
              return (
                <tr key={article.id}>
                  <td>{article.code}</td>
                  <td>{article.name}</td>
                  <td>{article.salesGroup || "—"}</td>
                  <td>{article.vatRatePct}</td>
                  <td>{article.lastPriceNet === null ? "—" : formatEur(article.lastPriceNet)}</td>
                  <td>{mapped?.recipeName ?? "Nije mapirano"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <h2 className="wolt-section">Dnevni zbrojevi</h2>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Datum</th><th>Lokal</th><th>Šifra</th><th>Artikl</th><th>Plaćanje</th><th>Količina</th><th>Neto bez PDV-a</th></tr></thead>
          <tbody>
            {board.sales.map((row) => (
              <tr key={row.id}>
                <td>{row.date}</td>
                <td>{row.objectName}</td>
                <td>{row.articleCode}</td>
                <td>{row.articleName}<span>{row.salesGroup}</span></td>
                <td>{row.paymentType || "—"}</td>
                <td>{row.quantity}</td>
                <td>{formatEur(row.netAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
