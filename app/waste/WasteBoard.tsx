"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { formatEur, formatIsoHr } from "@/lib/phase2-rules";
import { WASTE_REASON_LABELS, WASTE_REASONS } from "@/lib/waste-rules";

type Board = Awaited<ReturnType<typeof import("@/lib/waste").loadWasteBoard>>;

export function WasteBoard({ board, today, defaultLocationId }: { board: Board; today: string; defaultLocationId: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<"INGREDIENT" | "DISH">("INGREDIENT");

  async function send(url: string, body: unknown, method = "POST") {
    setBusy(true);
    setError("");
    const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(result.error || "Spremanje nije uspjelo.");
      return false;
    }
    router.refresh();
    return true;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const ok = await send("/api/waste", {
      locationId: String(form.get("locationId") ?? ""),
      occurredOn: String(form.get("occurredOn") ?? ""),
      itemKind: kind,
      ingredientId: String(form.get("ingredientId") ?? ""),
      recipeId: String(form.get("recipeId") ?? ""),
      inventoryItemId: String(form.get("inventoryItemId") ?? ""),
      name: String(form.get("name") ?? ""),
      quantity: String(form.get("quantity") ?? ""),
      unit: String(form.get("unit") ?? ""),
      reason: String(form.get("reason") ?? ""),
      note: String(form.get("note") ?? ""),
    });
    if (ok) event.currentTarget.reset();
  }

  return (
    <div className="wolt-page waste-page">
      <div className="eyebrow">OTPAD</div>
      <h1 className="page-title">Brzi unos otpada</h1>
      <p className="lead">Namirnica ili jelo, količina i razlog. Vrijednost je neto trošak bez PDV-a. Tjedni zbroj ulazi u odstupanje food costa.</p>
      <form className="inline-form wolt-filters" method="get">
        <label>Tjedan<input type="date" name="week" defaultValue={board.week} /></label>
        <label>Objekt
          <select name="location" defaultValue={board.locationId ?? ""}>
            <option value="">Svi objekti</option>
            {board.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
        </label>
        <button className="primary" type="submit">Prikaži</button>
      </form>
      <div className="stats wolt-finance-kpis">
        <div className="stat"><span>TJEDAN BEZ PDV-A</span><strong>{formatEur(board.totals.totalNet)}</strong><small>{formatIsoHr(board.week)} – {formatIsoHr(board.to)}</small></div>
        {WASTE_REASONS.map((reason) => (
          <div className="stat" key={reason}><span>{WASTE_REASON_LABELS[reason].toLocaleUpperCase("hr-HR")}</span><strong>{formatEur(board.totals.byReason[reason])}</strong></div>
        ))}
      </div>
      <form className="employee-form waste-form" onSubmit={onSubmit}>
        <h2>Novi otpis</h2>
        <label>Objekt
          <select name="locationId" required defaultValue={defaultLocationId}>{board.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
        </label>
        <label>Datum<input type="date" name="occurredOn" required defaultValue={today} /></label>
        <label>Vrsta
          <select value={kind} onChange={(event) => setKind(event.target.value as "INGREDIENT" | "DISH")}>
            <option value="INGREDIENT">Namirnica</option>
            <option value="DISH">Jelo</option>
          </select>
        </label>
        {kind === "INGREDIENT" ? (
          <label>Namirnica
            <select name="ingredientId" defaultValue="">
              <option value="">Upišite naziv ispod</option>
              {board.ingredients.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        ) : (
          <label>Jelo
            <select name="recipeId" defaultValue="">
              <option value="">Upišite naziv ispod</option>
              {board.recipes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        )}
        <label>Naziv ako nije na popisu<input name="name" maxLength={120} /></label>
        <label>Količina<input name="quantity" required inputMode="decimal" /></label>
        <label>Jedinica<input name="unit" defaultValue={kind === "DISH" ? "porcija" : "kg"} /></label>
        <label>Razlog
          <select name="reason" required defaultValue="ISTEKLO">{WASTE_REASONS.map((reason) => <option key={reason} value={reason}>{WASTE_REASON_LABELS[reason]}</option>)}</select>
        </label>
        <label>Skladišni artikl <span className="optional">neobavezno, skida zalihu</span>
          <select name="inventoryItemId" defaultValue="">
            <option value="">Poveži po nazivu</option>
            {board.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label>Bilješka<input name="note" maxLength={200} /></label>
        {error ? <div className="form-error">{error}</div> : null}
        <button className="primary setup-submit" disabled={busy} type="submit">{busy ? "Spremam…" : "Zabilježi otpad"}</button>
      </form>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Dan</th><th>Stavka</th><th>Razlog</th><th>Bez PDV-a</th><th></th></tr></thead>
          <tbody>
            {board.entries.map((entry) => (
              <tr key={entry.id}>
                <td>{formatIsoHr(entry.occurredOn)}<span>{entry.locationName}</span></td>
                <td>{entry.name}<span>{entry.quantity.toLocaleString("hr-HR")} {entry.unit}</span></td>
                <td>{entry.reasonLabel}</td>
                <td>{formatEur(entry.netCost)}</td>
                <td>{board.canDelete ? <button className="text-button" type="button" onClick={() => send("/api/waste", { id: entry.id }, "DELETE")}>Obriši</button> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
