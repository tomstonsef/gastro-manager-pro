"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  MONTH_LABELS_HR,
  formatEur,
  formatHrDate,
  formatPct,
  nextPeriod,
  periodLabel,
  previousPeriod,
  type SpendBundle,
  type SpendEntryView,
} from "@/lib/supplier-spending-rules";

type ModalKind = "import" | "manual" | null;

function hrefFor(year: number, month: number, search: string) {
  const params = new URLSearchParams({ year: String(year), month: String(month) });
  if (search) params.set("search", search);
  return `/supplier-spending?${params.toString()}`;
}

export function SupplierSpendingBoard({ initial, search }: { initial: SpendBundle; search: string }) {
  const router = useRouter();
  const [view, setView] = useState<"grouped" | "flat">("grouped");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [modal, setModal] = useState<ModalKind>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState(search);
  const period = initial.period;
  const prev = previousPeriod(period);
  const next = nextPeriod(period);
  const years = useMemo(() => {
    const set = new Set(initial.availableMonths.map((row) => row.year));
    set.add(period.year);
    set.add(period.year - 1);
    set.add(period.year + 1);
    return [...set].sort((a, b) => b - a);
  }, [initial.availableMonths, period.year]);
  const flatEntries = useMemo(
    () => initial.suppliers.flatMap((supplier) => supplier.entries)
      .sort((a, b) => b.entryDate.localeCompare(a.entryDate) || a.supplierName.localeCompare(b.supplierName, "hr")),
    [initial.suppliers],
  );
  const empty = initial.totals.entryCount === 0;

  useEffect(() => {
    if (!modal) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModal(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal]);

  function go(year: number, month: number, nextSearch = query) {
    router.push(hrefFor(year, month, nextSearch.trim()));
  }

  async function onImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    const response = await fetch("/api/supplier-spending/import", { method: "POST", body: new FormData(form) });
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(result.error || "Uvoz nije uspio.");
      return;
    }
    setModal(null);
    router.refresh();
  }

  async function onManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const payload = {
      year: period.year,
      month: period.month,
      supplierName: String(form.get("supplierName") ?? ""),
      entryDate: String(form.get("entryDate") ?? ""),
      documentNumber: String(form.get("documentNumber") ?? ""),
      documentType: String(form.get("documentType") ?? "PRIMKA"),
      warehouseGroup: String(form.get("warehouseGroup") ?? ""),
      netAmount: String(form.get("netAmount") ?? ""),
      vatAmount: String(form.get("vatAmount") ?? ""),
      grossAmount: String(form.get("grossAmount") ?? ""),
      notes: String(form.get("notes") ?? ""),
    };
    const response = await fetch("/api/supplier-spending", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(result.error || "Unos nije spremljen.");
      return;
    }
    setModal(null);
    router.refresh();
  }

  async function onDelete(entry: SpendEntryView) {
    if (!window.confirm(`Obrisati ${entry.documentNumber} · ${entry.supplierName}?`)) return;
    const response = await fetch(`/api/supplier-spending/${entry.id}`, { method: "DELETE" });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      setError(result.error || "Brisanje nije uspjelo.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="spend-page">
      <div className="eyebrow">REMARIS</div>
      <div className="spend-heading">
        <div>
          <h1 className="page-title">Potrošnja dobavljača</h1>
          <p className="lead">Mjesečni pregled primki i računa iz Remarisa. Remaris Ukupno je iznos bez PDV-a. PDV se može dopuniti po dokumentu.</p>
        </div>
        <div className="spend-heading-actions">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="primary setup-link" href={`/api/supplier-spending/export?year=${period.year}&month=${period.month}`}>Izvoz u Excel (.xlsx)</a>
          <button className="primary" type="button" onClick={() => { setError(""); setModal("import"); }}>Uvoz iz Remarisa (CSV/Excel)</button>
          <button className="primary" type="button" onClick={() => { setError(""); setModal("manual"); }}>Ručni unos</button>
        </div>
      </div>
      {error && !modal ? <div className="form-error">{error}</div> : null}
      <form
        className="inline-form spend-filters"
        onSubmit={(event) => {
          event.preventDefault();
          go(period.year, period.month, query);
        }}
      >
        <button className="hours-secondary" type="button" onClick={() => go(prev.year, prev.month)}>Prethodni</button>
        <label>Mjesec
          <select value={period.month} onChange={(event) => go(period.year, Number(event.target.value))}>
            {MONTH_LABELS_HR.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
          </select>
        </label>
        <label>Godina
          <select value={period.year} onChange={(event) => go(Number(event.target.value), period.month)}>
            {years.map((year) => <option key={year} value={year}>{year}.</option>)}
          </select>
        </label>
        <button className="hours-secondary" type="button" onClick={() => go(next.year, next.month)}>Sljedeći</button>
        <label>Pretraga
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Dobavljač ili broj dokumenta" />
        </label>
        <button className="primary" type="submit">Traži</button>
      </form>
      <p className="lead">{periodLabel(period)}.{initial.lastImportedAt ? ` · zadnji uvoz ${new Date(initial.lastImportedAt).toLocaleString("hr-HR")}` : ""}</p>
      <div className="stats spend-kpis">
        <div className="stat"><span>UKUPNA POTROŠNJA (BEZ PDV-a)</span><strong>{formatEur(initial.totals.netTotal)}</strong><small>Remaris Ukupno, bez PDV-a</small></div>
        <div className="stat"><span>PDV / S PDV-om</span><strong>{formatEur(initial.totals.vatTotal)}</strong><small>Bruto {formatEur(initial.totals.grossTotal)}</small></div>
        <div className="stat"><span>BROJ DOBAVLJAČA</span><strong>{initial.totals.supplierCount.toLocaleString("hr-HR")}</strong><small>U odabranom mjesecu</small></div>
        <div className="stat"><span>BROJ DOKUMENATA</span><strong>{initial.totals.entryCount.toLocaleString("hr-HR")}</strong><small>Primke i računi</small></div>
        <div className="stat"><span>PROMJENA U ODNOSU NA PROŠLI MJESEC</span><strong>{formatPct(initial.totals.deltaPct)}</strong><small>Prethodni mjesec bez PDV-a {formatEur(initial.totals.prevGrossTotal)}</small></div>
      </div>
      <div className="spend-toggle" role="tablist" aria-label="Prikaz potrošnje">
        <button className={view === "grouped" ? "active" : undefined} type="button" onClick={() => setView("grouped")}>Po dobavljačima</button>
        <button className={view === "flat" ? "active" : undefined} type="button" onClick={() => setView("flat")}>Svi pojedinačni dokumenti</button>
      </div>
      {empty ? (
        <p className="empty-note">
          Nema unosa za {periodLabel(period)}. Automatska mjesečna sinkronizacija iz Remarisa radi zadnjeg dana u mjesecu u 19:00.
          Možete i ručno učitati CSV ili Excel izvoz, ili dodati pojedinačni dokument.
        </p>
      ) : view === "grouped" ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Dobavljač</th>
                <th>Dokumenti</th>
                <th>Neto (bez PDV-a)</th>
                <th>PDV</th>
                <th>Bruto (s PDV-om)</th>
                <th>Udio</th>
                <th>Promjena</th>
              </tr>
            </thead>
            <tbody>
              {initial.suppliers.map((supplier) => {
                const key = supplier.supplierName;
                const expanded = Boolean(open[key]);
                return (
                  <SupplierGroup
                    key={key}
                    supplier={supplier}
                    expanded={expanded}
                    onToggle={() => setOpen((current) => ({ ...current, [key]: !expanded }))}
                    onDelete={onDelete}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Dobavljač</th>
                <th>Datum</th>
                <th>Broj dokumenta</th>
                <th>Tip</th>
                <th>Skladište</th>
                <th>Neto (bez PDV-a)</th>
                <th>PDV</th>
                <th>Bruto (s PDV-om)</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {flatEntries.map((entry) => (
                <tr key={entry.id}>
                  <td>{entry.supplierName}</td>
                  <td>{formatHrDate(entry.entryDate)}</td>
                  <td>{entry.documentNumber}<span>{entry.notes ?? ""}</span></td>
                  <td>{entry.documentType}</td>
                  <td>{entry.warehouseGroup ?? "—"}</td>
                  <td>{formatEur(entry.netAmount)}</td>
                  <td>{formatEur(entry.vatAmount)}</td>
                  <td>{formatEur(entry.grossAmount)}</td>
                  <td><button className="text-button" type="button" onClick={() => onDelete(entry)}>Obriši</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal ? (
        <div className="hours-overlay" role="presentation" onMouseDown={() => setModal(null)}>
          <div className="hours-modal spend-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
            {modal === "import" ? (
              <>
                <h2>Uvoz iz Remarisa</h2>
                <p className="hours-modal-copy">Učitajte CSV, XLS ili XLSX izvoz. Stupci: dobavljač, datum, broj dokumenta, neto, PDV i bruto.</p>
                {error ? <div className="form-error">{error}</div> : null}
                <form onSubmit={onImport}>
                  <input type="hidden" name="year" value={period.year} />
                  <input type="hidden" name="month" value={period.month} />
                  <label>Datoteka
                    <input name="file" type="file" accept=".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required />
                  </label>
                  <label className="check"><input type="checkbox" name="replaceMonth" value="1" /> Zamijeni postojeće unose ovog mjeseca</label>
                  <div className="hours-modal-actions">
                    <button className="hours-secondary" type="button" onClick={() => setModal(null)}>Odustani</button>
                    <button className="hours-primary" type="submit" disabled={busy}>{busy ? "Uvoz…" : "Uvezi"}</button>
                  </div>
                </form>
              </>
            ) : (
              <>
                <h2>Ručni unos</h2>
                <p className="hours-modal-copy">Pojedinačna primka ili račun za {periodLabel(period)}.</p>
                {error ? <div className="form-error">{error}</div> : null}
                <form onSubmit={onManual}>
                  <label>Dobavljač<input name="supplierName" required minLength={1} /></label>
                  <label>Datum<input name="entryDate" type="date" required defaultValue={`${period.year}-${String(period.month).padStart(2, "0")}-01`} /></label>
                  <label>Broj dokumenta<input name="documentNumber" required /></label>
                  <label>Tip
                    <select name="documentType" defaultValue="PRIMKA">
                      <option value="PRIMKA">Primka</option>
                      <option value="RACUN">Račun</option>
                      <option value="ODOBRENJE">Odobrenje</option>
                    </select>
                  </label>
                  <label>Skladište <span className="optional">nije obavezno</span><input name="warehouseGroup" /></label>
                  <div className="spend-money-grid">
                    <label>Neto bez PDV-a (€)<input name="netAmount" inputMode="decimal" required /></label>
                    <label>PDV (€)<input name="vatAmount" inputMode="decimal" /></label>
                    <label>Bruto s PDV-om (€)<input name="grossAmount" inputMode="decimal" /></label>
                  </div>
                  <label>Napomena<textarea name="notes" rows={2} /></label>
                  <div className="hours-modal-actions">
                    <button className="hours-secondary" type="button" onClick={() => setModal(null)}>Odustani</button>
                    <button className="hours-primary" type="submit" disabled={busy}>{busy ? "Spremanje…" : "Spremi"}</button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SupplierGroup({
  supplier,
  expanded,
  onToggle,
  onDelete,
}: {
  supplier: SpendBundle["suppliers"][number];
  expanded: boolean;
  onToggle: () => void;
  onDelete: (entry: SpendEntryView) => void;
}) {
  return (
    <>
      <tr className="spend-supplier-row">
        <td>
          <button className="text-button" type="button" onClick={onToggle} aria-expanded={expanded}>
            {expanded ? "▾" : "▸"} {supplier.supplierName}
          </button>
        </td>
        <td>{supplier.entryCount.toLocaleString("hr-HR")}</td>
        <td>{formatEur(supplier.netTotal)}</td>
        <td>{formatEur(supplier.vatTotal)}</td>
        <td><strong>{formatEur(supplier.grossTotal)}</strong></td>
        <td>{supplier.sharePct.toLocaleString("hr-HR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %</td>
        <td>{formatPct(supplier.deltaPct)}</td>
      </tr>
      {expanded ? supplier.entries.map((entry) => (
        <tr key={entry.id} className="spend-entry-row">
          <td>{formatHrDate(entry.entryDate)}<span>{entry.documentType}{entry.warehouseGroup ? ` · ${entry.warehouseGroup}` : ""}</span></td>
          <td colSpan={2}>{entry.documentNumber}<span>{entry.notes ?? ""}</span></td>
          <td>{formatEur(entry.netAmount)}</td>
          <td>{formatEur(entry.vatAmount)}</td>
          <td>{formatEur(entry.grossAmount)}</td>
          <td colSpan={2}><button className="text-button" type="button" onClick={() => onDelete(entry)}>Obriši</button></td>
        </tr>
      )) : null}
    </>
  );
}
