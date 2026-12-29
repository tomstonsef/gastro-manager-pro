"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LOCATION_LOGOS, logoSrc } from "@/lib/brand";
import {
  formatEur,
  formatIsoHr,
  moneyString,
  parseMoney,
  parseOrders,
  parseRate,
  payoutLabel,
  settleEntry,
  type PayoutStatus,
  type WoltBrandView,
  type WoltEntryView,
  type WoltSummary,
} from "@/lib/wolt-rules";

type LocationOption = { id: string; name: string };

type EntryForm = {
  id: string | null;
  brandId: string;
  entryDate: string;
  ordersCount: string;
  grossSales: string;
  commissionRate: string;
  commissionAmount: string;
  promoFee: string;
  payoutStatus: PayoutStatus;
  note: string;
};

type BrandForm = {
  id: string | null;
  name: string;
  locationId: string;
  logoKey: string;
  accentColor: string;
  woltVenueId: string;
  woltUrl: string;
  commissionRate: string;
  notes: string;
  isActive: boolean;
};

type ConfirmState = { kind: "entry" | "brand"; id: string; label: string };

function rateField(value: number) {
  return moneyString(value).replace(".", ",");
}

export function WoltBoard({
  writer,
  today,
  preset,
  from,
  to,
  brandId,
  locationId,
  periodError,
  locations,
  brands,
  entries,
  summary,
  companyBrandCount,
  defaultLocationId,
}: {
  writer: boolean;
  today: string;
  preset: "month" | "previous" | "custom";
  from: string;
  to: string;
  brandId: string;
  locationId: string;
  periodError: string;
  locations: LocationOption[];
  brands: WoltBrandView[];
  entries: WoltEntryView[];
  summary: WoltSummary;
  companyBrandCount: number;
  defaultLocationId: string;
}) {
  const router = useRouter();
  const entryTitleId = useId();
  const brandTitleId = useId();
  const confirmTitleId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [entry, setEntry] = useState<EntryForm | null>(null);
  const [brand, setBrand] = useState<BrandForm | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [setupLocation, setSetupLocation] = useState(defaultLocationId);
  const activeBrands = brands.filter((item) => item.isActive);
  const exportParams = new URLSearchParams({ period: preset, from, to });
  if (brandId) exportParams.set("brand", brandId);
  if (locationId) exportParams.set("location", locationId);

  useEffect(() => {
    if (!entry && !brand && !confirm) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (confirm) setConfirm(null);
      else {
        setEntry(null);
        setBrand(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [entry, brand, confirm]);

  const preview = useMemo(() => {
    if (!entry) return null;
    const grossSales = parseMoney(entry.grossSales);
    const commissionRate = parseRate(entry.commissionRate);
    const promoFee = entry.promoFee.trim() ? parseMoney(entry.promoFee) : 0;
    const override = entry.commissionAmount.trim() ? parseMoney(entry.commissionAmount) : null;
    if (grossSales === null || commissionRate === null || promoFee === null) return null;
    if (entry.commissionAmount.trim() && override === null) return null;
    return settleEntry({
      grossSales,
      commissionRate,
      promoFee,
      commissionAmount: entry.commissionAmount.trim() ? override : null,
    });
  }, [entry]);

  async function send(url: string, method: string, body?: unknown) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(url, {
        method,
        headers: body === undefined ? undefined : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(payload?.error ?? "Spremanje nije uspjelo.");
        return false;
      }
      setEntry(null);
      setBrand(null);
      setConfirm(null);
      router.refresh();
      return true;
    } catch {
      setError("Spremanje nije uspjelo. Provjerite vezu i pokušajte ponovno.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function openEntry(row?: WoltEntryView) {
    const selected = row ? brands.find((item) => item.id === row.brandId) : activeBrands[0];
    setError("");
    setEntry({
      id: row?.id ?? null,
      brandId: row?.brandId ?? selected?.id ?? "",
      entryDate: row?.entryDate ?? today,
      ordersCount: row ? String(row.ordersCount) : "",
      grossSales: row ? rateField(row.grossSales) : "",
      commissionRate: rateField(row?.commissionRate ?? selected?.commissionRate ?? 30),
      commissionAmount: row?.commissionOverridden ? rateField(row.commissionAmount) : "",
      promoFee: row ? rateField(row.promoFee) : "0,00",
      payoutStatus: row?.payoutStatus ?? "PENDING",
      note: row?.note ?? "",
    });
  }

  function openBrand(row?: WoltBrandView) {
    setError("");
    setBrand({
      id: row?.id ?? null,
      name: row?.name ?? "",
      locationId: row?.locationId ?? defaultLocationId ?? locations[0]?.id ?? "",
      logoKey: row?.logoKey ?? "",
      accentColor: row?.accentColor ?? "",
      woltVenueId: row?.woltVenueId ?? "",
      woltUrl: row?.woltUrl ?? "",
      commissionRate: rateField(row?.commissionRate ?? 30),
      notes: row?.notes ?? "",
      isActive: row?.isActive ?? true,
    });
  }

  function onBrandPick(nextId: string) {
    const next = brands.find((item) => item.id === nextId);
    setEntry((current) => current ? { ...current, brandId: nextId, commissionRate: rateField(next?.commissionRate ?? 30), commissionAmount: "" } : current);
  }

  function onLogo(logoKey: string) {
    const logo = LOCATION_LOGOS.find((item) => item.key === logoKey);
    setBrand((current) => {
      if (!current) return current;
      const previous = LOCATION_LOGOS.find((item) => item.key === current.logoKey);
      const customAccent = current.accentColor && current.accentColor !== previous?.accent;
      return { ...current, logoKey, accentColor: customAccent ? current.accentColor : logo?.accent ?? "" };
    });
  }

  async function saveEntry(event: FormEvent) {
    event.preventDefault();
    if (!entry || !writer) return;
    const ordersCount = parseOrders(entry.ordersCount);
    const grossSales = parseMoney(entry.grossSales);
    const commissionRate = parseRate(entry.commissionRate);
    const promoFee = entry.promoFee.trim() ? parseMoney(entry.promoFee) : 0;
    const commissionAmount = entry.commissionAmount.trim() ? parseMoney(entry.commissionAmount) : null;
    if (!entry.brandId || ordersCount === null || grossSales === null || commissionRate === null || promoFee === null || (entry.commissionAmount.trim() && commissionAmount === null)) {
      setError("Provjerite brend, narudžbe, bruto, proviziju i promo trošak.");
      return;
    }
    const body = {
      brandId: entry.brandId,
      entryDate: entry.entryDate,
      ordersCount,
      grossSales,
      commissionRate,
      commissionAmount: entry.commissionAmount.trim() ? commissionAmount : null,
      promoFee,
      payoutStatus: entry.payoutStatus,
      note: entry.note,
    };
    await send(entry.id ? `/api/wolt/entries/${entry.id}` : "/api/wolt/entries", entry.id ? "PATCH" : "POST", body);
  }

  async function saveBrand(event: FormEvent) {
    event.preventDefault();
    if (!brand || !writer) return;
    const commissionRate = parseRate(brand.commissionRate);
    if (brand.name.trim().length < 2 || !brand.locationId || commissionRate === null) {
      setError("Provjerite naziv, lokaciju i proviziju.");
      return;
    }
    const body = {
      name: brand.name,
      locationId: brand.locationId,
      logoKey: brand.logoKey || null,
      accentColor: brand.accentColor || null,
      woltVenueId: brand.woltVenueId,
      woltUrl: brand.woltUrl,
      commissionRate,
      notes: brand.notes,
      isActive: brand.isActive,
    };
    await send(brand.id ? `/api/wolt/brands/${brand.id}` : "/api/wolt/brands", brand.id ? "PATCH" : "POST", body);
  }

  return (
    <div className="wolt-page" aria-busy={busy}>
      <div className="eyebrow">WOLT</div>
      <nav className="subnav" aria-label="Wolt moduli">
        <Link className="active" href="/wolt">Promet i brendovi</Link>
        <Link href="/wolt/financije">Financije</Link>
      </nav>
      <div className="wolt-heading">
        <div>
          <h1 className="page-title">Virtualni brendovi i isplate</h1>
          <p className="lead">Svaki Wolt brend pripada fizičkoj lokaciji. Provizija se računa po unosu, a zadana je ona s brenda.</p>
        </div>
        {writer ? (
          <div className="wolt-heading-actions">
            <button className="primary" type="button" onClick={() => openEntry()} disabled={activeBrands.length === 0}>Brzi unos</button>
            <button className="hours-secondary" type="button" onClick={() => openBrand()} disabled={locations.length === 0}>Novi brend</button>
          </div>
        ) : null}
      </div>
      {periodError ? <div className="form-error">{periodError}</div> : null}
      {error && !entry && !brand && !confirm ? <div className="form-error">{error}</div> : null}

      <form className="inline-form wolt-filters" method="get" key={`${preset}|${from}|${to}|${brandId}|${locationId}`}>
        <label>Razdoblje
          <select name="period" defaultValue={preset}>
            <option value="month">Ovaj mjesec</option>
            <option value="previous">Prošli mjesec</option>
            <option value="custom">Prilagođeni raspon</option>
          </select>
        </label>
        <label>Od<input type="date" name="from" defaultValue={from} /></label>
        <label>Do<input type="date" name="to" defaultValue={to} /></label>
        <label>Brend
          <select name="brand" defaultValue={brandId}>
            <option value="">Svi brendovi</option>
            {brands.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label>Lokacija
          <select name="location" defaultValue={locationId}>
            <option value="">Sve lokacije</option>
            {locations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <button className="primary" type="submit">Filtriraj</button>
      </form>
      <p className="lead">Prikaz {formatIsoHr(from)} – {formatIsoHr(to)}. <a href={`/api/wolt/export?${exportParams.toString()}`}>Izvoz CSV</a></p>

      <div className="stats wolt-kpis">
        <div className="stat"><span>Ukupan bruto promet (€)</span><strong>{formatEur(summary.grossSales)}</strong><small>Svi brendovi u filtru</small></div>
        <div className="stat"><span>Broj narudžbi</span><strong>{summary.ordersCount.toLocaleString("hr-HR")}</strong><small>Zbroj unosa</small></div>
        <div className="stat"><span>Prosječna narudžba (€)</span><strong>{formatEur(summary.averageOrder)}</strong><small>Bruto podijeljen s narudžbama</small></div>
        <div className="stat"><span>Wolt provizija i troškovi (€)</span><strong>{formatEur(summary.fees)}</strong><small>Provizija + promo</small></div>
        <div className="stat"><span>Neto za isplatu (€)</span><strong className={summary.netPayout < 0 ? "wolt-negative" : undefined}>{formatEur(summary.netPayout)}</strong><small>Nakon provizije i troškova</small></div>
      </div>

      {companyBrandCount === 0 && writer ? (
        <section className="panel wolt-setup">
          <h2>Brzo postavljanje 3 ZAP Wolt brenda</h2>
          <p>Stvara Zap Kitchen and Bar, Zap Street Food i Zapalačinke na odabranoj lokaciji, sa znakovima iz kataloga. Ne upisuje promet, narudžbe ni isplate.</p>
          {locations.length === 0 ? <p className="empty-note">Najprije dodajte fizičku lokaciju, na primjer Pogon.</p> : (
            <div className="wolt-setup-row">
              <label>Lokacija
                <select value={setupLocation} onChange={(event) => setSetupLocation(event.target.value)}>
                  {locations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
              <button className="primary" type="button" disabled={busy || !setupLocation} onClick={() => send("/api/wolt/brands", "POST", { preset: "zap", locationId: setupLocation })}>
                Brzo postavljanje 3 ZAP Wolt brenda
              </button>
            </div>
          )}
        </section>
      ) : null}

      <h2 className="wolt-section">Brendovi u razdoblju</h2>
      {brands.length === 0 ? <p className="empty-note">Nema Wolt brendova za ovaj prikaz.</p> : (
        <div className="wolt-brands">
          {brands.map((item) => {
            const src = logoSrc(item.logoKey);
            return (
              <article className={item.id === brandId ? "wolt-brand is-selected" : "wolt-brand"} key={item.id} style={item.accentColor ? { borderTopColor: item.accentColor } : undefined}>
                <header>
                  {src ? <Image src={src} alt="" width={64} height={64} /> : <span className="wolt-fallback" style={{ background: item.accentColor ?? "#262262" }}>{item.name.slice(0, 1)}</span>}
                  <div>
                    <h3>{item.name}</h3>
                    <p>{item.locationName}</p>
                    <span className={item.isActive ? "tag ready" : "tag"}>{item.isActive ? "Aktivan" : "Neaktivan"}</span>
                  </div>
                </header>
                <dl>
                  <div><dt>Provizija</dt><dd>{rateField(item.commissionRate)}%</dd></div>
                  <div><dt>Bruto</dt><dd>{formatEur(item.grossSales)}</dd></div>
                  <div><dt>Narudžbe</dt><dd>{item.ordersCount.toLocaleString("hr-HR")}</dd></div>
                  <div><dt>Neto</dt><dd>{formatEur(item.netPayout)}</dd></div>
                </dl>
                <footer>
                  {item.woltUrl ? <a href={item.woltUrl} target="_blank" rel="noopener noreferrer">Wolt stranica</a> : <span>Nema Wolt poveznice</span>}
                  {writer ? <button className="text-button" type="button" onClick={() => openBrand(item)}>Uredi</button> : null}
                </footer>
              </article>
            );
          })}
        </div>
      )}

      <div className="wolt-section-row" id="unosi">
        <h2>Tablica unosa</h2>
        {writer ? <button className="text-button" type="button" onClick={() => openEntry()} disabled={activeBrands.length === 0}>Brzi unos dnevnog/periodnog prometa</button> : <p>Pregled je dostupan. Unose rade vlasnik, administrator i voditelj.</p>}
      </div>
      {entries.length === 0 ? <p className="empty-note">Nema unosa za ovaj raspon.</p> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Datum</th><th>Brend</th><th>Lokacija</th><th>Narudžbe</th><th>Bruto</th><th>Provizija</th><th>Promo</th><th>Neto</th><th>Status</th><th>Akcije</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((row) => (
                <tr key={row.id}>
                  <td>{formatIsoHr(row.entryDate)}</td>
                  <td>{row.brandName}{row.note ? <span>{row.note}</span> : null}</td>
                  <td>{row.locationName ?? "—"}</td>
                  <td>{row.ordersCount.toLocaleString("hr-HR")}</td>
                  <td>{formatEur(row.grossSales)}</td>
                  <td>{formatEur(row.commissionAmount)}<span>{rateField(row.commissionRate)}%{row.commissionOverridden ? " · ručno" : ""}</span></td>
                  <td>{formatEur(row.promoFee)}</td>
                  <td className={row.netPayout < 0 ? "wolt-negative" : undefined}>{formatEur(row.netPayout)}</td>
                  <td><span className={row.payoutStatus === "PAID" ? "tag ready" : "tag warn"}>{payoutLabel(row.payoutStatus)}</span></td>
                  <td className="wolt-actions">
                    {writer ? (
                      <>
                        <button className="text-button" type="button" disabled={busy} onClick={() => send(`/api/wolt/entries/${row.id}`, "PATCH", { payoutStatus: row.payoutStatus === "PAID" ? "PENDING" : "PAID" })}>
                          {row.payoutStatus === "PAID" ? "Na čekanju" : "Isplaćeno"}
                        </button>
                        <button className="text-button" type="button" onClick={() => openEntry(row)}>Uredi</button>
                        <button className="text-button wolt-danger" type="button" onClick={() => setConfirm({ kind: "entry", id: row.id, label: `${formatIsoHr(row.entryDate)} · ${row.brandName}` })}>Obriši</button>
                      </>
                    ) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="wolt-section-row" id="brendovi">
        <h2>Upravljanje brendovima</h2>
      </div>
      {brands.length === 0 ? null : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Brend</th><th>Lokacija</th><th>Provizija</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {brands.map((item) => (
                <tr key={item.id}>
                  <td>{item.name}<span>{item.slug}</span></td>
                  <td>{item.locationName}</td>
                  <td>{rateField(item.commissionRate)}%</td>
                  <td>{item.isActive ? "Aktivan" : "Neaktivan"}</td>
                  <td className="wolt-actions">
                    {writer ? (
                      <>
                        <button className="text-button" type="button" onClick={() => openBrand(item)}>Uredi</button>
                        <button className="text-button" type="button" disabled={busy} onClick={() => send(`/api/wolt/brands/${item.id}`, "PATCH", { isActive: !item.isActive })}>
                          {item.isActive ? "Deaktiviraj" : "Aktiviraj"}
                        </button>
                        <button className="text-button wolt-danger" type="button" onClick={() => setConfirm({ kind: "brand", id: item.id, label: item.name })}>Obriši</button>
                      </>
                    ) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {entry ? (
        <div className="hours-overlay" role="presentation">
          <div className="hours-modal" role="dialog" aria-modal="true" aria-labelledby={entryTitleId}>
            <h2 id={entryTitleId}>{entry.id ? "Uredi Wolt unos" : "Brzi unos Wolt prometa"}</h2>
            <p className="hours-modal-copy">Neto je bruto minus provizija minus promo trošak. Prazan iznos provizije računa se iz postotka.</p>
            {error ? <div className="form-error">{error}</div> : null}
            <form onSubmit={saveEntry}>
              <label>Brend
                <select value={entry.brandId} onChange={(event) => onBrandPick(event.target.value)} required>
                  <option value="">Odaberite</option>
                  {brands.filter((item) => item.isActive || item.id === entry.brandId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
              <label>Datum<input type="date" required value={entry.entryDate} onChange={(event) => setEntry({ ...entry, entryDate: event.target.value })} /></label>
              <div className="wolt-money-grid">
                <label>Broj narudžbi<input inputMode="numeric" required value={entry.ordersCount} onChange={(event) => setEntry({ ...entry, ordersCount: event.target.value })} /></label>
                <label>Bruto promet (€)<input inputMode="decimal" required value={entry.grossSales} onChange={(event) => setEntry({ ...entry, grossSales: event.target.value })} /></label>
                <label>Provizija (%)<input inputMode="decimal" required value={entry.commissionRate} onChange={(event) => setEntry({ ...entry, commissionRate: event.target.value })} /></label>
                <label>Iznos provizije (€) <span className="optional">prazno = izračun</span><input inputMode="decimal" value={entry.commissionAmount} onChange={(event) => setEntry({ ...entry, commissionAmount: event.target.value })} /></label>
                <label>Promo / oglas (€)<input inputMode="decimal" value={entry.promoFee} onChange={(event) => setEntry({ ...entry, promoFee: event.target.value })} /></label>
                <label>Status isplate
                  <select value={entry.payoutStatus} onChange={(event) => setEntry({ ...entry, payoutStatus: event.target.value === "PAID" ? "PAID" : "PENDING" })}>
                    <option value="PENDING">Na čekanju</option>
                    <option value="PAID">Isplaćeno</option>
                  </select>
                </label>
              </div>
              <label>Bilješka<textarea maxLength={500} value={entry.note} onChange={(event) => setEntry({ ...entry, note: event.target.value })} /></label>
              <p className="wolt-preview" aria-live="polite">
                {preview ? (
                  <>
                    <span>Neto za isplatu</span>
                    <strong>{formatEur(preview.netPayout)}</strong>
                    <span>Provizija {formatEur(preview.commissionAmount)}</span>
                  </>
                ) : <span>Unesite ispravan bruto, proviziju i promo da se neto izračuna.</span>}
              </p>
              <div className="hours-modal-actions">
                <button className="hours-secondary" type="button" onClick={() => { setEntry(null); setError(""); }}>Odustani</button>
                <button className="hours-primary" type="submit" disabled={busy || !preview}>Spremi unos</button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {brand ? (
        <div className="hours-overlay" role="presentation">
          <div className="hours-modal" role="dialog" aria-modal="true" aria-labelledby={brandTitleId}>
            <h2 id={brandTitleId}>{brand.id ? "Uredi Wolt brend" : "Novi Wolt brend"}</h2>
            <p className="hours-modal-copy">Brend je virtualan i vezan je uz jednu fizičku lokaciju.</p>
            {error ? <div className="form-error">{error}</div> : null}
            <form onSubmit={saveBrand}>
              <label>Naziv<input required minLength={2} maxLength={80} value={brand.name} onChange={(event) => setBrand({ ...brand, name: event.target.value })} /></label>
              <label>Lokacija
                <select required value={brand.locationId} onChange={(event) => setBrand({ ...brand, locationId: event.target.value })}>
                  <option value="">Odaberite</option>
                  {locations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
              <label>Znak
                <select value={brand.logoKey} onChange={(event) => onLogo(event.target.value)}>
                  <option value="">Bez znaka</option>
                  {LOCATION_LOGOS.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
                </select>
              </label>
              <label>Naglasna boja <span className="optional">#RRGGBB</span><input value={brand.accentColor} onChange={(event) => setBrand({ ...brand, accentColor: event.target.value })} placeholder="#14205A" /></label>
              <label>Provizija (%)<input required inputMode="decimal" value={brand.commissionRate} onChange={(event) => setBrand({ ...brand, commissionRate: event.target.value })} /></label>
              <label>Wolt venue ID <span className="optional">neobavezno</span><input maxLength={80} value={brand.woltVenueId} onChange={(event) => setBrand({ ...brand, woltVenueId: event.target.value })} /></label>
              <label>Wolt poveznica <span className="optional">neobavezno</span><input type="url" value={brand.woltUrl} onChange={(event) => setBrand({ ...brand, woltUrl: event.target.value })} /></label>
              <label>Bilješka<textarea maxLength={500} value={brand.notes} onChange={(event) => setBrand({ ...brand, notes: event.target.value })} /></label>
              <label className="check"><input type="checkbox" checked={brand.isActive} onChange={(event) => setBrand({ ...brand, isActive: event.target.checked })} /> Aktivan</label>
              <div className="hours-modal-actions">
                <button className="hours-secondary" type="button" onClick={() => { setBrand(null); setError(""); }}>Odustani</button>
                <button className="hours-primary" type="submit" disabled={busy}>Spremi brend</button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {confirm ? (
        <div className="hours-overlay" role="presentation">
          <div className="hours-modal" role="dialog" aria-modal="true" aria-labelledby={confirmTitleId}>
            <h2 id={confirmTitleId}>{confirm.kind === "brand" ? "Obrisati brend?" : "Obrisati unos?"}</h2>
            <p className="hours-modal-copy">
              {confirm.kind === "brand"
                ? `${confirm.label} i svi njegovi unosi prometa bit će obrisani.`
                : `Unos ${confirm.label} bit će obrisan. Brend ostaje.`}
            </p>
            {error ? <div className="form-error">{error}</div> : null}
            <div className="hours-modal-actions">
              <button className="hours-secondary" type="button" onClick={() => { setConfirm(null); setError(""); }}>Odustani</button>
              <button className="hours-danger" type="button" disabled={busy} onClick={() => send(confirm.kind === "brand" ? `/api/wolt/brands/${confirm.id}` : `/api/wolt/entries/${confirm.id}`, "DELETE")}>
                Obriši
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
