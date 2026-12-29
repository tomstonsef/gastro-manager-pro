"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { formatEur, formatHrPct } from "@/lib/food-cost-rules";

type Detail = Awaited<ReturnType<typeof import("@/lib/food-cost").loadRecipeDetail>>;

export function RecipeDetail({ detail }: { detail: Detail }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const view = detail.view;

  async function send(url: string, method: string, body?: unknown) {
    setBusy(true);
    setError("");
    const response = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(result.error || "Spremanje nije uspjelo.");
      return false;
    }
    router.refresh();
    return true;
  }

  async function onLine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const ingredientId = String(form.get("ingredientId") ?? "");
    const subRecipeId = String(form.get("subRecipeId") ?? "");
    const ok = await send(`/api/recipes/${detail.recipe.id}/lines`, "POST", {
      ingredientId,
      subRecipeId,
      quantity: String(form.get("quantity") ?? ""),
      wastePct: String(form.get("wastePct") ?? ""),
    });
    if (ok) event.currentTarget.reset();
  }

  async function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await send(`/api/recipes/${detail.recipe.id}`, "POST", {
      name: String(form.get("name") ?? ""),
      kind: String(form.get("kind") ?? "DISH"),
      brandId: String(form.get("brandId") ?? ""),
      yieldQty: String(form.get("yieldQty") ?? "1"),
      yieldUnit: String(form.get("yieldUnit") ?? "porcija"),
      wastePct: String(form.get("wastePct") ?? "0"),
      vatRatePct: String(form.get("vatRatePct") ?? ""),
      sellingPriceGross: String(form.get("sellingPriceGross") ?? ""),
      targetFoodCostPct: String(form.get("targetFoodCostPct") ?? ""),
      notes: String(form.get("notes") ?? ""),
    });
  }

  return (
    <div className="wolt-page">
      <p className="lead"><Link href="/recipes">Natrag na recepture</Link> · <Link href="/allergens">Alergeni jela</Link></p>
      <h1 className="page-title">{detail.recipe.name}</h1>
      <p className="lead">Iznosi su bez PDV-a. Prodajna cijena s PDV-om pretvara se stopom {detail.recipe.vatRatePct.toString()} %.</p>
      {error ? <div className="form-error">{error}</div> : null}
      {view ? (
        <div className="stats wolt-finance-kpis">
          <div className="stat"><span>TROŠAK PORCIJE</span><strong>{formatEur(view.portionCost)}</strong><small>bez PDV-a</small></div>
          <div className="stat"><span>NETO CIJENA</span><strong>{view.sellingPriceNet === null ? "—" : formatEur(view.sellingPriceNet)}</strong><small>bez PDV-a</small></div>
          <div className="stat"><span>MARŽA</span><strong>{view.margin === null ? "—" : formatEur(view.margin)}</strong><small>{formatHrPct(view.marginPct)}</small></div>
          <div className="stat"><span>FOOD COST</span><strong>{formatHrPct(view.foodCostPct)}</strong><small>{view.overTarget ? "Iznad cilja" : "Unutar cilja"}</small></div>
        </div>
      ) : null}
      <form className="employee-form" onSubmit={onSave}>
        <label>Naziv<input name="name" defaultValue={detail.recipe.name} required /></label>
        <label>Vrsta
          <select name="kind" defaultValue={detail.recipe.kind}><option value="DISH">Jelo</option><option value="SUBRECIPE">Podreceptura</option></select>
        </label>
        <label>Brend
          <select name="brandId" defaultValue={detail.recipe.brandId ?? ""}><option value="">Zajedničko</option>{detail.board.brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select>
        </label>
        <label>Prinos<input name="yieldQty" defaultValue={String(detail.recipe.yieldQty)} /></label>
        <label>Jedinica prinosa<input name="yieldUnit" defaultValue={detail.recipe.yieldUnit} /></label>
        <label>Otpad %<input name="wastePct" defaultValue={String(detail.recipe.wastePct)} /></label>
        <label>PDV %<input name="vatRatePct" defaultValue={String(detail.recipe.vatRatePct)} /></label>
        <label>Prodajna cijena s PDV-om (€)<input name="sellingPriceGross" defaultValue={detail.recipe.sellingPriceGross === null ? "" : String(detail.recipe.sellingPriceGross)} /></label>
        <label>Ciljni food cost %<input name="targetFoodCostPct" defaultValue={detail.recipe.targetFoodCostPct === null ? "" : String(detail.recipe.targetFoodCostPct)} /></label>
        <label>Bilješka<input name="notes" defaultValue={detail.recipe.notes ?? ""} /></label>
        <button className="primary" type="submit" disabled={busy}>Spremi recepturu</button>
      </form>
      <h2 className="wolt-section">Sastojci</h2>
      <form className="employee-form" onSubmit={onLine}>
        <label>Namirnica
          <select name="ingredientId" defaultValue=""><option value="">—</option>{detail.board.ingredients.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.unit}){item.genericArticle ? " · opći/generički" : ""}{item.genericArticle && !item.priceLocked ? " · cijena nije za recepturu" : ""}</option>)}</select>
        </label>
        <label>Podreceptura
          <select name="subRecipeId" defaultValue=""><option value="">—</option>{detail.board.recipes.filter((row) => row.id !== detail.recipe.id).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select>
        </label>
        <label>Količina<input name="quantity" required /></label>
        <label>Otpad stavke %<input name="wastePct" /></label>
        <button className="primary" type="submit" disabled={busy}>Dodaj stavku</button>
      </form>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Stavka</th><th>Količina</th><th>Otpad</th><th></th></tr></thead>
          <tbody>
            {detail.recipe.lines.map((line) => (
              <tr key={line.id}>
                <td>{line.ingredient?.name ?? line.subRecipe?.name ?? "—"}<span>{line.ingredient?.unit ?? line.subRecipe?.yieldUnit ?? ""}</span></td>
                <td>{line.quantity}</td>
                <td>{line.wastePct === null ? "—" : `${line.wastePct} %`}</td>
                <td><button className="text-button" type="button" disabled={busy} onClick={() => send(`/api/recipes/${detail.recipe.id}/lines`, "DELETE", { id: line.id })}>Obriši</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
