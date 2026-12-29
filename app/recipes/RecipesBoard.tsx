"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { formatEur, formatHrPct } from "@/lib/food-cost-rules";

type Board = Awaited<ReturnType<typeof import("@/lib/food-cost").loadRecipesBoard>>;

export function RecipesBoard({ board, tab }: { board: Board; tab: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = tab === "namirnice" || tab === "postavke" ? tab : "jela";

  async function send(url: string, body: unknown) {
    setBusy(true);
    setError("");
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(result.error || "Spremanje nije uspjelo.");
      return false;
    }
    router.refresh();
    return true;
  }

  async function onIngredient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const ok = await send("/api/recipes", {
      entity: "ingredient",
      name: String(form.get("name") ?? ""),
      unit: String(form.get("unit") ?? ""),
      groupName: String(form.get("groupName") ?? ""),
      currentNetPrice: String(form.get("currentNetPrice") ?? ""),
      priceLocked: form.get("priceLocked") === "on",
      genericArticle: form.get("genericArticle") === "on",
    });
    if (ok) event.currentTarget.reset();
  }

  async function onRecipe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const ok = await send("/api/recipes", {
      name: String(form.get("name") ?? ""),
      kind: String(form.get("kind") ?? "DISH"),
      brandId: String(form.get("brandId") ?? ""),
      yieldQty: String(form.get("yieldQty") ?? "1"),
      yieldUnit: String(form.get("yieldUnit") ?? "porcija"),
      wastePct: String(form.get("wastePct") ?? "0"),
      vatRatePct: String(form.get("vatRatePct") ?? ""),
      sellingPriceGross: String(form.get("sellingPriceGross") ?? ""),
      targetFoodCostPct: String(form.get("targetFoodCostPct") ?? ""),
    });
    if (ok) event.currentTarget.reset();
  }

  async function onSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await send("/api/food-cost/settings", {
      targetFoodCostPct: String(form.get("targetFoodCostPct") ?? ""),
      priceAlertPct: String(form.get("priceAlertPct") ?? ""),
      defaultFoodVatPct: String(form.get("defaultFoodVatPct") ?? ""),
      defaultDrinkVatPct: String(form.get("defaultDrinkVatPct") ?? ""),
    });
  }

  return (
    <div className="wolt-page">
      <div className="eyebrow">RECEPTURE</div>
      <div className="wolt-heading">
        <div>
          <h1 className="page-title">Recepture i normativi</h1>
          <p className="lead">Trošak porcije, marža i food cost računaju se na neto osnovi, bez PDV-a. Prodajna cijena iz Remarisa unosi se s PDV-om i pretvara po stopi jela.</p>
        </div>
        <div className="wolt-heading-actions">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="primary setup-link" href="/api/recipes/export">Izvoz u Excel (.xlsx)</a>
        </div>
      </div>
      {error ? <div className="form-error">{error}</div> : null}
      <div className="spend-toggle wolt-finance-tabs">
        <Link className={active === "jela" ? "active" : ""} href="/recipes?tab=jela">Jela</Link>
        <Link className={active === "namirnice" ? "active" : ""} href="/recipes?tab=namirnice">Namirnice</Link>
        <Link className={active === "postavke" ? "active" : ""} href="/recipes?tab=postavke">Postavke</Link>
      </div>
      {board.alerts.length > 0 ? (
        <p className="lead">{board.alerts.map((dish) => <span key={dish.id} className="tag warn">{dish.name}: food cost {formatHrPct(dish.foodCostPct)}</span>)}</p>
      ) : null}

      {active === "jela" ? (
        <>
          <form className="employee-form" onSubmit={onRecipe}>
            <label>Naziv<input name="name" required /></label>
            <label>Vrsta
              <select name="kind" defaultValue="DISH"><option value="DISH">Jelo</option><option value="SUBRECIPE">Podreceptura</option></select>
            </label>
            <label>Brend
              <select name="brandId" defaultValue=""><option value="">Zajedničko / podreceptura</option>{board.brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select>
            </label>
            <label>Prinos<input name="yieldQty" defaultValue="1" /></label>
            <label>Jedinica prinosa<input name="yieldUnit" defaultValue="porcija" /></label>
            <label>Otpad %<input name="wastePct" defaultValue="0" /></label>
            <label>PDV %<input name="vatRatePct" placeholder="13 hrana / 25 piće" /></label>
            <label>Prodajna cijena s PDV-om (€)<input name="sellingPriceGross" /></label>
            <label>Ciljni food cost %<input name="targetFoodCostPct" placeholder={String(board.settings.targetFoodCostPct)} /></label>
            <button className="primary" type="submit" disabled={busy}>Spremi recepturu</button>
          </form>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Jelo</th><th>Brend</th><th>Trošak bez PDV-a</th><th>Neto cijena</th><th>Marža</th><th>Food cost</th></tr></thead>
              <tbody>
                {board.recipes.map((row) => (
                  <tr key={row.id}>
                    <td><Link href={`/recipes/${row.id}`}>{row.name}</Link><span>{row.kind === "SUBRECIPE" ? "Podreceptura" : "Jelo"} · {row.lineCount} stavki</span></td>
                    <td>{row.brandName}</td>
                    <td>{formatEur(row.portionCost)}</td>
                    <td>{row.sellingPriceNet === null ? "—" : formatEur(row.sellingPriceNet)}</td>
                    <td>{row.margin === null ? "—" : formatEur(row.margin)}</td>
                    <td>{formatHrPct(row.foodCostPct)}{row.overTarget ? " · iznad cilja" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {active === "namirnice" ? (
        <>
          <form className="employee-form" onSubmit={onIngredient}>
            <label>Naziv<input name="name" required /></label>
            <label>Jedinica<input name="unit" defaultValue="kg" /></label>
            <label>Grupa<input name="groupName" /></label>
            <label>Cijena bez PDV-a (€)<input name="currentNetPrice" /></label>
            <label className="weekly-check"><input type="checkbox" name="priceLocked" /> Ručna cijena, ne prepisuj iz primki</label>
            <label className="weekly-check"><input type="checkbox" name="genericArticle" /> Opći/generički artikl</label>
            <button className="primary" type="submit" disabled={busy}>Spremi namirnicu</button>
          </form>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Namirnica</th><th>Grupa</th><th>Cijena bez PDV-a</th><th>Izvor</th><th>Zadnja primka</th></tr></thead>
              <tbody>
                {board.ingredients.map((row) => (
                  <tr key={row.id}>
                    <td>{row.name}<span>{row.unit}{row.genericArticle ? " · opći/generički artikl" : ""}</span></td>
                    <td>{row.groupName}</td>
                    <td>{formatEur(row.currentNetPrice)}</td>
                    <td>{row.priceLocked ? "Ručno" : "Primka"}</td>
                    <td>{row.lastPurchaseSupplier ?? "—"}<span>{row.lastPurchaseDate ?? ""}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {active === "postavke" ? (
        <form className="employee-form" onSubmit={onSettings}>
          <label>Ciljni food cost %<input name="targetFoodCostPct" defaultValue={board.settings.targetFoodCostPct} /></label>
          <label>Prag upozorenja cijene %<input name="priceAlertPct" defaultValue={board.settings.priceAlertPct} /></label>
          <label>Zadani PDV hrane %<input name="defaultFoodVatPct" defaultValue={board.settings.defaultFoodVatPct} /></label>
          <label>Zadani PDV pića %<input name="defaultDrinkVatPct" defaultValue={board.settings.defaultDrinkVatPct} /></label>
          <button className="primary" type="submit" disabled={busy}>Spremi postavke</button>
        </form>
      ) : null}
    </div>
  );
}
