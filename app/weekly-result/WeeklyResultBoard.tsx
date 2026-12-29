"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { WeeklyResultBundle } from "@/lib/weekly-result-types";
import {
  FIXED_COST_CATEGORIES,
  FIXED_COST_CATEGORY_LABELS,
  FIXED_COST_FREQUENCIES,
  FIXED_COST_FREQUENCY_LABELS,
  basisLabel,
  basisTitle,
  defaultVatDeductible,
  formatEur,
  formatHrPct,
  formatIsoHr,
} from "@/lib/weekly-result-rules";

const TABS = [
  { id: "pregled", label: "Pregled" },
  { id: "tjedan", label: "Tjedan" },
  { id: "fiksni", label: "Fiksni troškovi" },
  { id: "place", label: "Plaće" },
  { id: "postavke", label: "Postavke" },
] as const;

function hrefFor(bundle: WeeklyResultBundle, extra: Record<string, string | undefined>) {
  const params = new URLSearchParams({ year: String(bundle.year) });
  if (bundle.locationId) params.set("location", bundle.locationId);
  params.set("week", bundle.selected.key);
  params.set("basis", bundle.basis);
  for (const [key, value] of Object.entries(extra)) {
    if (value) params.set(key, value);
    else params.delete(key);
  }
  return `/weekly-result?${params.toString()}`;
}

function exportHref(bundle: WeeklyResultBundle) {
  const params = new URLSearchParams({ year: String(bundle.year), week: bundle.selected.key, basis: bundle.basis });
  if (bundle.locationId) params.set("location", bundle.locationId);
  return `/api/weekly-result/export?${params.toString()}`;
}

function resultClass(value: number) {
  if (value > 0) return "weekly-profit";
  if (value < 0) return "weekly-loss";
  return "";
}

export function WeeklyResultBoard({ bundle, tab }: { bundle: WeeklyResultBundle; tab: string }) {
  const router = useRouter();
  const active = TABS.some((item) => item.id === tab) ? tab : "pregled";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const years = [bundle.year - 1, bundle.year, bundle.year + 1, 2025, 2026, 2027]
    .filter((year, index, all) => all.indexOf(year) === index)
    .sort((a, b) => b - a);
  const maxAbs = Math.max(...bundle.weeks.map((week) => Math.abs(week.result)), 1);
  const selected = bundle.selected;
  const vatWord = basisLabel(bundle.basis);
  const money = (label: string) => `${label} (${vatWord})`;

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

  async function onFixed(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const ok = await send("/api/weekly-result/fixed-costs", "POST", {
      locationId: String(form.get("locationId") ?? ""),
      category: String(form.get("category") ?? ""),
      name: String(form.get("name") ?? ""),
      amount: String(form.get("amount") ?? ""),
      vatAmount: String(form.get("vatAmount") ?? ""),
      vatDeductible: form.get("vatDeductible") === "on",
      frequency: String(form.get("frequency") ?? ""),
      validFrom: String(form.get("validFrom") ?? ""),
      validTo: String(form.get("validTo") ?? ""),
      note: String(form.get("note") ?? ""),
    });
    if (ok) event.currentTarget.reset();
  }

  async function onPayroll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await send("/api/weekly-result/payroll", "POST", {
      year: Number(form.get("year")),
      month: Number(form.get("month")),
      amount: String(form.get("amount") ?? ""),
      locationId: String(form.get("locationId") ?? ""),
      note: String(form.get("note") ?? ""),
    });
  }

  async function onSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await send("/api/weekly-result/settings", "POST", {
      woltSalesAlreadyInRemaris: form.get("woltSalesAlreadyInRemaris") === "on",
      purchaseVatRatePct: String(form.get("purchaseVatRatePct") ?? ""),
    });
  }

  async function onMap(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await send("/api/weekly-result/object-map", "POST", {
      objectName: String(form.get("objectName") ?? ""),
      locationId: String(form.get("locationId") ?? ""),
    });
  }

  return (
    <div className="wolt-page weekly-result-page">
      <div className="eyebrow">TJEDNI REZULTAT</div>
      <div className="wolt-heading">
        <div>
          <h1 className="page-title">Tjedni rezultat — {basisTitle(bundle.basis)}</h1>
          <p className="lead">Dobit i gubitak po ISO tjednima (ponedjeljak–nedjelja, Europe/Zagreb). Zadani prikaz je neto, bez PDV-a. Prekidač Bruto prikazuje iznose s PDV-om. <Link href="/weekly-alerts">Tjedna upozorenja</Link></p>
        </div>
        <div className="wolt-heading-actions">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="primary setup-link" href={exportHref(bundle)}>Izvoz u Excel (.xlsx)</a>
        </div>
      </div>
      {error ? <div className="form-error">{error}</div> : null}

      <form className="inline-form wolt-filters" method="get">
        <input type="hidden" name="tab" value={active} />
        <label>Osnova
          <select name="basis" defaultValue={bundle.basis}>
            <option value="net">Neto (bez PDV-a)</option>
            <option value="gross">Bruto (s PDV-om)</option>
          </select>
        </label>
        <label>Godina
          <select name="year" defaultValue={bundle.year}>
            {years.map((year) => <option key={year} value={year}>{year}.</option>)}
          </select>
        </label>
        <label>Tjedan
          <select name="week" defaultValue={selected.key}>
            {bundle.weeks.map((week) => (
              <option key={week.key} value={week.key}>{week.key} · {formatIsoHr(week.from)} – {formatIsoHr(week.to)}</option>
            ))}
          </select>
        </label>
        <label>Objekt
          <select name="location" defaultValue={bundle.locationId ?? ""}>
            <option value="">Cijela tvrtka</option>
            {bundle.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
        </label>
        <button className="primary" type="submit">Prikaži</button>
      </form>

      <div className="spend-toggle wolt-finance-tabs" role="tablist" aria-label="Tjedni rezultat">
        {TABS.map((item) => (
          <Link key={item.id} className={active === item.id ? "active" : ""} href={hrefFor(bundle, { tab: item.id })}>
            {item.label}
          </Link>
        ))}
      </div>

      {active === "pregled" || active === "tjedan" ? (
        <>
          <div className="stats wolt-finance-kpis">
            <div className="stat"><span>{money("PRIHOD")}</span><strong>{formatEur(selected.revenue)}</strong><small>{selected.key}</small></div>
            <div className="stat"><span>{money("RASHOD")}</span><strong>{formatEur(selected.expense)}</strong><small>Nabava, plaće, Wolt, fiksni, ostalo</small></div>
            <div className="stat"><span>{money("DOBIT / GUBITAK")}</span><strong className={resultClass(selected.result)}>{formatEur(selected.result)}</strong><small>{selected.result >= 0 ? "Dobit" : "Gubitak"}</small></div>
            <div className="stat"><span>{money("MARŽA")}</span><strong>{formatHrPct(selected.marginPct)}</strong><small>Rezultat / prihod</small></div>
            <div className="stat"><span>{money("UDIO WOLT")}</span><strong>{formatHrPct(selected.woltSharePct)}</strong><small>{formatEur(selected.remarisWoltRevenue)} od Remaris prometa</small></div>
            <div className="stat"><span>PDV OBVEZA (PROCJENA)</span><strong>{formatEur(selected.vatLiability)}</strong><small>Tjedan: izlazni PDV {formatEur(selected.outputVat)} − ulazni PDV {formatEur(selected.inputVat)}. Mjesec {bundle.monthVatLiability.month}: {formatEur(bundle.monthVatLiability.vatLiability)}</small></div>
          </div>
          {selected.badges.length > 0 ? (
            <p className="lead">{selected.badges.map((badge) => <span key={badge} className="tag warn">{badge}</span>)}</p>
          ) : null}
          <p className="lead">Izvor plaća: {selected.payrollSources.map((row) => `${row.month}: ${row.label}`).join(" · ") || "nema"}</p>
          {bundle.foodCost ? (
            <div className="stats wolt-finance-kpis">
              <div className="stat"><span>TEORETSKI FOOD COST</span><strong>{formatEur(bundle.foodCost.theoreticalCost)}</strong><small>{formatHrPct(bundle.foodCost.theoreticalPct)} · bez PDV-a</small></div>
              <div className="stat"><span>STVARNI FOOD COST</span><strong>{formatEur(bundle.foodCost.actualCost)}</strong><small>{formatHrPct(bundle.foodCost.actualPct)} · bez PDV-a</small></div>
              <div className="stat"><span>ODSTUPANJE FOOD COST</span><strong>{formatEur(bundle.foodCost.varianceEur)}</strong><small>{bundle.foodCost.variancePp === null ? "—" : `${bundle.foodCost.variancePp.toLocaleString("hr-HR")} p.p.`}</small></div>
            </div>
          ) : null}
        </>
      ) : null}

      {active === "pregled" ? (
        <>
          <h2 className="wolt-section">Rezultat ({vatWord}) po tjednima {bundle.year}.</h2>
          <div className="wolt-chart" aria-label="Graf rezultata po tjednima">
            {bundle.weeks.map((week) => (
              <div className="wolt-chart-row" key={week.key}>
                <Link href={hrefFor(bundle, { week: week.key, tab: "tjedan" })}>{week.key}</Link>
                <div className="wolt-chart-track">
                  <div
                    className={week.result < 0 ? "wolt-chart-bar weekly-bar-loss" : "wolt-chart-bar"}
                    style={{ width: `${Math.max(4, Math.round((Math.abs(week.result) / maxAbs) * 100))}%` }}
                  />
                </div>
                <span className={resultClass(week.result)}>{formatEur(week.result)}</span>
              </div>
            ))}
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tjedan</th><th>Od</th><th>Do</th><th>{money("Remaris")}</th><th>{money("od toga Wolt")}</th><th>Udio Wolt</th><th>{money("Nabava")}</th><th>Plaće</th><th>{money("Wolt troškovi")}</th><th>{money("Fiksni")}</th><th>{money("Ostalo")}</th><th>{money("Rashod")}</th><th>{money("Rezultat")}</th><th>Food cost</th><th>Labour</th><th>PDV obveza (procjena)</th>
                </tr>
              </thead>
              <tbody>
                {bundle.weeks.map((week) => (
                  <tr key={week.key}>
                    <td><Link href={hrefFor(bundle, { week: week.key, tab: "tjedan" })}>{week.key}</Link></td>
                    <td>{formatIsoHr(week.from)}</td>
                    <td>{formatIsoHr(week.to)}</td>
                    <td>{formatEur(week.remarisRevenue)}</td>
                    <td>{formatEur(week.remarisWoltRevenue)}</td>
                    <td>{formatHrPct(week.woltSharePct)}</td>
                    <td>{formatEur(week.supplierSpend)}</td>
                    <td>{formatEur(week.payroll)}</td>
                    <td>{formatEur(week.woltCosts)}</td>
                    <td>{formatEur(week.fixedTotal)}</td>
                    <td>{formatEur(week.otherExpense)}</td>
                    <td>{formatEur(week.expense)}</td>
                    <td className={resultClass(week.result)}>{formatEur(week.result)}</td>
                    <td>{formatHrPct(week.foodCostPct)}</td>
                    <td>{formatHrPct(week.labourPct)}</td>
                    <td>{formatEur(week.vatLiability)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="lead">Godina {bundle.year}: {money("prihod")} {formatEur(bundle.yearTotals.revenue)}, {money("rashod")} {formatEur(bundle.yearTotals.expense)}, {money("rezultat")} <span className={resultClass(bundle.yearTotals.result)}>{formatEur(bundle.yearTotals.result)}</span>.</p>
        </>
      ) : null}

      {active === "tjedan" ? (
        <div className="wolt-drill">
          <h2 className="wolt-section">{selected.key} · {formatIsoHr(selected.from)} – {formatIsoHr(selected.to)}</h2>
          <div className="table-wrap">
            <table className="data-table">
              <tbody>
                <tr><th>{money("Prihod Remaris")}</th><td>{formatEur(selected.remarisRevenue)}</td></tr>
                <tr><th>{money("Od toga Wolt (Remaris)")}</th><td>{formatEur(selected.remarisWoltRevenue)}</td></tr>
                <tr><th>{money("Od toga Glovo (Remaris)")}</th><td>{formatEur(selected.remarisGlovoRevenue)}</td></tr>
                <tr><th>Udio Wolt prodaje</th><td>{formatHrPct(selected.woltSharePct)}</td></tr>
                <tr><th>{money("Prihod Wolt iz obračuna")}</th><td>{formatEur(selected.woltRevenue)}</td></tr>
                <tr><th>{money("Ostali prihod")}</th><td>{formatEur(selected.otherRevenue)}</td></tr>
                <tr><th>{money("Nabava")}</th><td>{formatEur(selected.supplierSpend)}{selected.purchaseEstimated ? <span className="tag warn">procjena</span> : null}</td></tr>
                <tr><th>Plaće</th><td>{formatEur(selected.payroll)}</td></tr>
                <tr><th>Wolt provizija neto</th><td>{formatEur(selected.woltCommissionNet)}</td></tr>
                <tr><th>Wolt provizija bruto</th><td>{formatEur(selected.woltCommissionGross)}</td></tr>
                <tr><th>{money("Wolt ostale naknade")}</th><td>{formatEur(selected.woltOtherFees)}</td></tr>
                {FIXED_COST_CATEGORIES.map((category) => (
                  <tr key={category}><th>{money(FIXED_COST_CATEGORY_LABELS[category])}</th><td>{formatEur(selected.fixedByCategory[category])}</td></tr>
                ))}
                <tr><th>{money("Ostali rashod")}</th><td>{formatEur(selected.otherExpense)}</td></tr>
                <tr><th>{money("Ukupni rashod")}</th><td>{formatEur(selected.expense)}</td></tr>
                <tr><th>{money("Rezultat")}</th><td className={resultClass(selected.result)}>{formatEur(selected.result)}</td></tr>
                <tr><th>PDV obveza (procjena)</th><td>{formatEur(selected.vatLiability)}</td></tr>
                <tr><th>Food cost</th><td>{formatHrPct(selected.foodCostPct)}</td></tr>
                <tr><th>Labour</th><td>{formatHrPct(selected.labourPct)}</td></tr>
              </tbody>
            </table>
          </div>
          <h3>Remaris promet</h3>
          {selected.sources.remaris.length === 0 ? <p className="empty-note">Nema Remaris prometa za ovaj tjedan.</p> : (
            <div className="table-wrap"><table className="data-table"><thead><tr><th>Datum</th><th>Objekt</th><th>Blagajna</th><th>Plaćanje</th><th>Računi</th><th>Neto (bez PDV-a)</th><th>PDV</th><th>PNP</th><th>Bruto (s PDV-om)</th></tr></thead><tbody>
              {selected.sources.remaris.map((row, index) => <tr key={`${row.date}-${row.objectName}-${row.register}-${index}`}><td>{formatIsoHr(row.date)}</td><td>{row.objectName}</td><td>{row.register || "—"}</td><td>{row.paymentType || "—"}</td><td>{row.receiptCount}</td><td>{formatEur(row.net)}</td><td>{formatEur(row.vat)}</td><td>{formatEur(row.pnp)}</td><td>{formatEur(row.gross)}</td></tr>)}
            </tbody></table></div>
          )}
          <h3>Wolt obračuni</h3>
          {selected.sources.wolt.length === 0 ? <p className="empty-note">Nema Wolt obračuna koji diraju ovaj tjedan.</p> : (
            <div className="table-wrap"><table className="data-table"><thead><tr><th>Brend</th><th>Od</th><th>Do</th><th>Prodaja</th><th>Provizija neto</th><th>Provizija bruto</th><th>Naknade neto</th><th>Naknade bruto</th><th>Pretporez</th></tr></thead><tbody>
              {selected.sources.wolt.map((row, index) => <tr key={`${row.brandName}-${row.periodFrom}-${index}`}><td>{row.brandName}</td><td>{formatIsoHr(row.periodFrom)}</td><td>{formatIsoHr(row.periodTo)}</td><td>{formatEur(row.grossSales)}</td><td>{formatEur(row.commissionNet)}</td><td>{formatEur(row.commissionGross)}</td><td>{formatEur(row.otherFeesNet)}</td><td>{formatEur(row.otherFees)}</td><td>{formatEur(row.invoiceVat)}</td></tr>)}
            </tbody></table></div>
          )}
          <h3>Nabava</h3>
          {selected.sources.supplier.length === 0 ? <p className="empty-note">{bundle.locationId ? "Nabava iz Remarisa nema lokaciju i vidi se na prikazu cijele tvrtke." : "Nema nabave za ovaj tjedan."}</p> : (
            <div className="table-wrap"><table className="data-table"><thead><tr><th>Datum</th><th>Dobavljač</th><th>Neto (bez PDV-a)</th><th>PDV</th><th>Bruto (s PDV-om)</th><th>Osnova</th></tr></thead><tbody>
              {selected.sources.supplier.map((row, index) => <tr key={`${row.date}-${row.supplierName}-${index}`}><td>{formatIsoHr(row.date)}</td><td>{row.supplierName}</td><td>{formatEur(row.net)}</td><td>{formatEur(row.vat)}</td><td>{formatEur(row.gross)}</td><td>{row.estimated ? <span className="tag warn">procjena</span> : "stvarni PDV"}</td></tr>)}
            </tbody></table></div>
          )}
          <h3>Financije</h3>
          {selected.sources.finance.length === 0 ? <p className="empty-note">Nema unosa u Financijama za ovaj tjedan.</p> : (
            <div className="table-wrap"><table className="data-table"><thead><tr><th>Datum</th><th>Kategorija</th><th>Naslov</th><th>Iznos</th><th>Pravilo</th></tr></thead><tbody>
              {selected.sources.finance.map((row, index) => <tr key={`${row.date}-${row.title}-${index}`}><td>{formatIsoHr(row.date)}</td><td>{row.category}</td><td>{row.title}</td><td>{formatEur(row.amount)}</td><td>{row.reason}</td></tr>)}
            </tbody></table></div>
          )}
          <h3>Pravila dvostrukog brojanja</h3>
          <ul className="weekly-rules">{bundle.rules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
        </div>
      ) : null}

      {active === "fiksni" ? (
        <>
          <h2 className="wolt-section">Fiksni troškovi</h2>
          <p className="lead">Iznosi su bruto. Mjesečni, kvartalni i godišnji trošak dijeli se po danima razdoblja. Jednokratni bez datuma kraja ulazi na dan početka.</p>
          {bundle.canWrite ? (
            <form className="employee-form" onSubmit={onFixed}>
              <label>Naziv<input name="name" required /></label>
              <label>Kategorija
                <select name="category" defaultValue="NAJAM">{FIXED_COST_CATEGORIES.map((category) => <option key={category} value={category}>{FIXED_COST_CATEGORY_LABELS[category]}</option>)}</select>
              </label>
              <label>Iznos bruto (€)<input name="amount" required /></label>
              <label>PDV (€)<input name="vatAmount" /></label>
              <label className="weekly-check"><input type="checkbox" name="vatDeductible" defaultChecked={defaultVatDeductible("NAJAM")} /> PDV se može odbiti</label>
              <label>Učestalost
                <select name="frequency" defaultValue="MONTHLY">{FIXED_COST_FREQUENCIES.map((frequency) => <option key={frequency} value={frequency}>{FIXED_COST_FREQUENCY_LABELS[frequency]}</option>)}</select>
              </label>
              <label>Vrijedi od<input type="date" name="validFrom" required /></label>
              <label>Vrijedi do<input type="date" name="validTo" /></label>
              <label>Objekt
                <select name="locationId" defaultValue=""><option value="">Cijela tvrtka</option>{bundle.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
              </label>
              <label>Bilješka<input name="note" /></label>
              <button className="primary" type="submit" disabled={busy}>Spremi fiksni trošak</button>
            </form>
          ) : <p className="lead">Unos fiksnih troškova rade vlasnik i administrator.</p>}
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Naziv</th><th>Kategorija</th><th>Iznos (s PDV-om)</th><th>PDV</th><th>Odbitak</th><th>Učestalost</th><th>Od</th><th>Do</th><th>Objekt</th><th></th></tr></thead>
              <tbody>
                {bundle.fixedCosts.map((cost) => (
                  <tr key={cost.id}>
                    <td>{cost.name}</td>
                    <td>{cost.categoryLabel}</td>
                    <td>{formatEur(cost.amount)}</td>
                    <td>{cost.vatAmount === null ? "—" : formatEur(cost.vatAmount)}</td>
                    <td>{cost.vatDeductible ? "PDV se može odbiti" : "PDV se ne odbija"}</td>
                    <td>{FIXED_COST_FREQUENCY_LABELS[cost.frequency]}</td>
                    <td>{formatIsoHr(cost.validFrom)}</td>
                    <td>{cost.validTo ? formatIsoHr(cost.validTo) : "—"}</td>
                    <td>{cost.locationName ?? "Tvrtka"}</td>
                    <td>{bundle.canWrite ? <button className="text-button" type="button" disabled={busy} onClick={() => send(`/api/weekly-result/fixed-costs/${cost.id}`, "DELETE")}>Obriši</button> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {active === "place" ? (
        <>
          <h2 className="wolt-section">Trošak plaća</h2>
          <p className="lead">Aplikacija nema rekapitulacije plaća s bruto II. Redoslijed izvora: ručni unos bruto II, zatim Financije kategorija Plaće, zatim zbroj ugovorenih mjesečnih plaća aktivnih zaposlenika. Ručni unos nadjačava automatsku vrijednost.</p>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Mjesec</th><th>Izvor</th><th>Iznos</th></tr></thead>
              <tbody>
                {bundle.payrollMonths.filter((row) => row.month.startsWith(String(bundle.year))).map((row) => (
                  <tr key={row.month}><td>{row.month}</td><td>{row.label}</td><td>{formatEur(row.amount)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          {bundle.canWrite ? (
            <form className="employee-form" onSubmit={onPayroll}>
              <label>Godina<input name="year" type="number" defaultValue={bundle.year} required /></label>
              <label>Mjesec<input name="month" type="number" min={1} max={12} required /></label>
              <label>Trošak plaća (bruto II) (€)<input name="amount" required /></label>
              <label>Objekt
                <select name="locationId" defaultValue=""><option value="">Cijela tvrtka</option>{bundle.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
              </label>
              <label>Bilješka<input name="note" /></label>
              <button className="primary" type="submit" disabled={busy}>Spremi ručni trošak plaća</button>
            </form>
          ) : null}
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Godina</th><th>Mjesec</th><th>Iznos</th><th>Bilješka</th><th></th></tr></thead>
              <tbody>
                {bundle.payrollOverrides.map((row) => (
                  <tr key={row.id}>
                    <td>{row.year}.</td>
                    <td>{row.month}.</td>
                    <td>{formatEur(row.amount)}</td>
                    <td>{row.note ?? "—"}</td>
                    <td>{bundle.canWrite ? <button className="text-button" type="button" disabled={busy} onClick={() => send(`/api/weekly-result/payroll/${row.id}`, "DELETE")}>Obriši</button> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {active === "postavke" ? (
        <>
          <h2 className="wolt-section">Postavke</h2>
          <form className="employee-form" onSubmit={onSettings}>
            <label className="weekly-check">
              <input type="checkbox" name="woltSalesAlreadyInRemaris" defaultChecked={bundle.woltSalesAlreadyInRemaris} disabled={!bundle.canWrite} />
              Wolt prodaja je već u Remaris prometu
            </label>
            <label>Procijenjena stopa PDV-a na nabavu (%)
              <input name="purchaseVatRatePct" defaultValue={bundle.purchaseVatRateDerived ? "" : String(bundle.purchaseVatRatePct)} placeholder={String(bundle.purchaseVatRatePct)} />
            </label>
            <p className="lead">{bundle.purchaseVatRateDerived ? `Stopa nije ručno postavljena. Koristi se izvedena stopa ${bundle.purchaseVatRatePct} % iz Remaris prodaje.` : `Ručna stopa ${bundle.purchaseVatRatePct} %.`} Procjena vrijedi samo za bruto prikaz nabave dok dokument nema stvarni PDV. Na neto osnovi nabava je Remaris Ukupno, bez procjene.</p>
            <p className="lead">Zadano je uključeno: Wolt narudžbe već ulaze u Remaris kasu na ZAP Gripe. Wolt bruto prodaja iz obračuna se tada ne zbraja ponovno. Wolt provizija i naknade i dalje ulaze u rashod. Udio Wolt prodaje računa se iz Remaris načina plaćanja Wolt.</p>
            {bundle.canWrite ? <button className="primary" type="submit" disabled={busy}>Spremi postavke</button> : <p className="lead">Postavke mijenjaju vlasnik i administrator.</p>}
          </form>
          <h3>Mapiranje Remaris lokala</h3>
          <p className="lead">ZAP Kitchen & Bar ide na glavni restoran, ZAP Gripe na Pogon. Mapiranje se može promijeniti.</p>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Remaris lokal</th><th>Objekt u aplikaciji</th></tr></thead>
              <tbody>
                {bundle.objectMaps.map((row) => <tr key={row.id}><td>{row.objectName}</td><td>{row.locationName}</td></tr>)}
              </tbody>
            </table>
          </div>
          {bundle.canWrite ? (
            <form className="employee-form" onSubmit={onMap}>
              <label>Remaris lokal<input name="objectName" required placeholder="ZAP Gripe" /></label>
              <label>Objekt
                <select name="locationId" required defaultValue="">{bundle.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
              </label>
              <button className="primary" type="submit" disabled={busy}>Spremi mapiranje</button>
            </form>
          ) : null}
          <h3>Uvoz Remaris prometa</h3>
          <p className="lead">Vlasnik ili administrator šalje POST /api/remaris/daily-sales/import. Redak: date, objectName, register, paymentType, receiptCount, net, vat, pnp, gross. Ponovljeni uvoz istog ključa ažurira iznose.</p>
          <h3>Uvoz nabave</h3>
          <p className="lead">Ulazi po brojevima: POST /api/supplier-spending/import. Remaris Ukupno je neto bez PDV-a. Pošaljite netAmount ili grossAmount kao neto, i vatAmount kad je PDV poznat. Tada je grossAmount = netAmount + vatAmount. Ponovljeni uvoz istog sourceRef ažurira PDV bez novog retka.</p>
          <h3>Pravila</h3>
          <ul className="weekly-rules">{bundle.rules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
        </>
      ) : null}
    </div>
  );
}
