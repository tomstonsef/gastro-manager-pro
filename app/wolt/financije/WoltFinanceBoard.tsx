"use client";

import Link from "next/link";
import {
  MONTH_LABELS_HR,
  WOLT_SALES_VAT_NOTE,
  formatEur,
  formatIsoHr,
  kindLabel,
  monthLabel,
  type FinanceKpis,
} from "@/lib/wolt-finance-rules";
import type { FinanceBundle, OrderView, PeriodView } from "@/lib/wolt-finance-rules";

const TABS = [
  { id: "pregled", label: "Pregled" },
  { id: "prihodi", label: "Prihodi" },
  { id: "rashodi", label: "Rashodi" },
  { id: "provizija", label: "Provizija" },
  { id: "isplate", label: "Isplate" },
  { id: "dokumenti", label: "Dokumenti" },
  { id: "narudzbe", label: "Narudžbe" },
  { id: "obavijesti", label: "Obavijesti o proviziji" },
  { id: "napomene", label: "Napomene" },
] as const;

function hrefFor(bundle: FinanceBundle, extra: Record<string, string | undefined>) {
  const params = new URLSearchParams({
    preset: bundle.filter.preset,
    year: String(bundle.filter.year),
    month: String(bundle.filter.month),
    from: bundle.filter.from,
    to: bundle.filter.to,
  });
  if (bundle.filter.brandId) params.set("brand", bundle.filter.brandId);
  for (const [key, value] of Object.entries(extra)) {
    if (value) params.set(key, value);
    else params.delete(key);
  }
  return `/wolt/financije?${params.toString()}`;
}

function exportHref(bundle: FinanceBundle) {
  const params = new URLSearchParams({
    preset: bundle.filter.preset,
    year: String(bundle.filter.year),
    month: String(bundle.filter.month),
    from: bundle.filter.from,
    to: bundle.filter.to,
  });
  if (bundle.filter.brandId) params.set("brand", bundle.filter.brandId);
  return `/api/wolt/finance/export?${params.toString()}`;
}

function pct(value: number) {
  return `${value.toLocaleString("hr-HR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
}

function Badge({ ok }: { ok: boolean }) {
  return <span className={ok ? "tag ready" : "tag bad"}>{ok ? "Usklađeno" : "Odstupanje"}</span>;
}

export function WoltFinanceBoard({
  bundle,
  tab,
  periodId,
  page,
  orders,
  filterError,
}: {
  bundle: FinanceBundle;
  tab: string;
  periodId: string;
  page: number;
  orders: { orders: OrderView[]; total: number; page: number; pageSize: number; period: PeriodView | null } | null;
  filterError: string;
}) {
  const active = TABS.some((item) => item.id === tab) ? tab : "pregled";
  const selected = bundle.periods.find((period) => period.id === periodId) ?? null;
  const years = [bundle.filter.year - 1, bundle.filter.year, bundle.filter.year + 1, 2025, 2026]
    .filter((year, index, all) => all.indexOf(year) === index)
    .sort((a, b) => b - a);
  const maxMonth = Math.max(...bundle.monthly.map((row) => Math.abs(row.grossSales)), 1);

  return (
    <div className="wolt-page wolt-finance-page">
      <div className="eyebrow">WOLT FINANCIJE</div>
      <div className="wolt-heading">
        <div>
          <h1 className="page-title">Prihodi, rashodi i isplate</h1>
          <p className="lead">Petodnevna Wolt obračunska razdoblja: izvješće o prodaji, račun Wolta i izvješće o uplati. {WOLT_SALES_VAT_NOTE}</p>
        </div>
        <div className="wolt-heading-actions">
          <Link className="hours-secondary setup-link" href="/wolt">Promet i brendovi</Link>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="primary setup-link" href={exportHref(bundle)}>Izvoz u Excel (.xlsx)</a>
        </div>
      </div>
      {filterError ? <div className="form-error">{filterError}</div> : null}

      <form className="inline-form wolt-filters" method="get">
        <label>Prikaz
          <select name="preset" defaultValue={bundle.filter.preset}>
            <option value="year">Godina</option>
            <option value="month">Mjesec</option>
            <option value="custom">Raspon datuma</option>
          </select>
        </label>
        <label>Godina
          <select name="year" defaultValue={bundle.filter.year}>
            {years.map((year) => <option key={year} value={year}>{year}.</option>)}
          </select>
        </label>
        <label>Mjesec
          <select name="month" defaultValue={bundle.filter.month}>
            {MONTH_LABELS_HR.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
          </select>
        </label>
        <label>Od<input type="date" name="from" defaultValue={bundle.filter.from} /></label>
        <label>Do<input type="date" name="to" defaultValue={bundle.filter.to} /></label>
        <label>Brend
          <select name="brand" defaultValue={bundle.filter.brandId ?? ""}>
            <option value="">Svi brendovi</option>
            {bundle.brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
          </select>
        </label>
        <input type="hidden" name="tab" value={active} />
        <button className="primary" type="submit">Filtriraj</button>
      </form>
      <p className="lead">
        Prikaz {formatIsoHr(bundle.filter.from)} – {formatIsoHr(bundle.filter.to)}.
        {bundle.lastImportedAt ? ` Zadnji uvoz ${new Date(bundle.lastImportedAt).toLocaleString("hr-HR")}.` : " Još nema uvezenih obračuna."}
      </p>

      <Kpis kpis={bundle.kpis} />

      <div className="spend-toggle wolt-finance-tabs" role="tablist" aria-label="Wolt financije">
        {TABS.map((item) => (
          <Link key={item.id} className={active === item.id ? "active" : undefined} href={hrefFor(bundle, { tab: item.id, period: periodId || undefined, page: undefined })}>
            {item.label}
          </Link>
        ))}
      </div>

      {active === "pregled" ? (
        <>
          <h2 className="wolt-section">Mjesečni pregled po brendu</h2>
          {bundle.monthly.length === 0 ? <p className="empty-note">Nema obračuna za ovaj filtar. Uvoz ide nakon deploya preko API-ja.</p> : (
            <>
              <div className="wolt-chart" aria-label="Bruto prodaja po mjesecu">
                {bundle.monthly.map((row) => (
                  <div className="wolt-chart-row" key={`${row.month}-${row.brandId}`}>
                    <span>{monthLabel(row.month)} · {row.brandName}</span>
                    <div className="wolt-chart-track"><div className="wolt-chart-bar" style={{ width: `${Math.max(4, (Math.abs(row.grossSales) / maxMonth) * 100)}%` }} /></div>
                    <strong>{formatEur(row.grossSales)}</strong>
                  </div>
                ))}
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Mjesec</th><th>Brend</th><th>Prihod s PDV-om</th><th>Provizija neto</th><th>Provizija bruto</th><th>%</th><th>Ostale naknade</th><th>Ukupni rashod</th><th>Neto isplata</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.monthly.map((row) => (
                      <tr key={`${row.month}-${row.brandId}`}>
                        <td>{monthLabel(row.month)}</td>
                        <td>{row.brandName}</td>
                        <td>{formatEur(row.grossSales)}</td>
                        <td>{formatEur(row.commissionNet)}</td>
                        <td>{formatEur(row.commissionGross)}</td>
                        <td>{pct(row.commissionPct)}</td>
                        <td>{formatEur(row.otherFeesGross)}</td>
                        <td>{formatEur(row.totalExpense)}</td>
                        <td>{formatEur(row.netPayout)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      ) : null}

      {active === "prihodi" ? (
        <>
          <h2 className="wolt-section">Prihodi — bruto prodaja s PDV-om</h2>
          <PeriodTable bundle={bundle} periods={bundle.periods} tab="prihodi" />
          <h2 className="wolt-section">Ispravci na izvješću o uplati</h2>
          {bundle.incomeCorrections.length === 0 ? <p className="empty-note">Nema ispravaka u filtru.</p> : (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Brend</th><th>Razdoblje</th><th>Opis</th><th>Neto</th><th>PDV</th><th>Bruto</th></tr></thead>
                <tbody>
                  {bundle.incomeCorrections.map((row) => (
                    <tr key={row.id}>
                      <td>{row.brandName}</td>
                      <td>{formatIsoHr(row.periodFrom)} – {formatIsoHr(row.periodTo)}</td>
                      <td>{row.description ?? "—"}</td>
                      <td>{formatEur(row.net)}</td>
                      <td>{formatEur(row.vat)}</td>
                      <td>{formatEur(row.gross)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}

      {active === "rashodi" ? (
        <>
          <h2 className="wolt-section">Rashodi — stavke Wolt računa</h2>
          <p className="lead">PDV 25 % na ovim stavkama je pretporez s računa Wolt Zagreb d.o.o.</p>
          <LinesTable lines={bundle.expenseLines} grouped />
        </>
      ) : null}

      {active === "provizija" ? (
        <>
          <h2 className="wolt-section">Provizija — stopa, osnovica i provjera osnovica × stopa</h2>
          {bundle.commissionLines.length === 0 ? <p className="empty-note">Nema stavki provizije.</p> : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Brend</th><th>Razdoblje</th><th>Vrsta</th><th>Stopa</th><th>Osnovica s PDV-om</th><th>Osnovica × stopa</th><th>Neto</th><th>Provjera</th></tr>
                </thead>
                <tbody>
                  {bundle.commissionLines.map((line) => (
                    <tr key={line.id}>
                      <td>{line.brandName}</td>
                      <td>{formatIsoHr(line.periodFrom)} – {formatIsoHr(line.periodTo)}</td>
                      <td>{line.kindLabel}<span>{line.description ?? ""}</span></td>
                      <td>{line.ratePct === null ? "—" : pct(line.ratePct)}</td>
                      <td>{line.baseSalesGross === null ? "—" : formatEur(line.baseSalesGross)}</td>
                      <td>{line.expectedNet === null ? "—" : formatEur(line.expectedNet)}</td>
                      <td>{formatEur(line.net)}</td>
                      <td><Badge ok={line.rateCheckOk} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}

      {active === "isplate" ? (
        <>
          <h2 className="wolt-section">Isplate — neto = bruto prodaja + ispravci + odbitak računa</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Razdoblje</th><th>Brend</th><th>Bruto s PDV-om</th><th>Ispravci</th><th>Odbitak računa</th><th>Neto isplata</th><th>Provjera</th></tr>
              </thead>
              <tbody>
                {bundle.periods.map((period) => (
                  <tr key={period.id}>
                    <td><Link href={hrefFor(bundle, { tab: "isplate", period: period.id })}>{formatIsoHr(period.periodFrom)} – {formatIsoHr(period.periodTo)}</Link></td>
                    <td>{period.brandName}</td>
                    <td>{formatEur(period.grossSales)}</td>
                    <td>{formatEur(period.payoutCorrections)}</td>
                    <td>{formatEur(period.woltInvoiceDeducted)}</td>
                    <td>{formatEur(period.netPayout)}</td>
                    <td><Badge ok={period.validationOk} />{period.validationIssues[0] ? <span>{period.validationIssues[0]}</span> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {active === "dokumenti" ? (
        <>
          <h2 className="wolt-section">Dokumenti po razdoblju</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Razdoblje</th><th>Brend</th><th>Račun</th><th>Datum računa</th><th>Dospijeće</th><th>Uplata</th><th>Prodaja</th></tr>
              </thead>
              <tbody>
                {bundle.periods.map((period) => (
                  <tr key={period.id}>
                    <td><Link href={hrefFor(bundle, { tab: "dokumenti", period: period.id })}>{formatIsoHr(period.periodFrom)} – {formatIsoHr(period.periodTo)}</Link></td>
                    <td>{period.brandName}</td>
                    <td>{period.invoiceDocumentNumber ?? "—"}</td>
                    <td>{period.invoiceDocumentDate ? formatIsoHr(period.invoiceDocumentDate) : "—"}</td>
                    <td>{period.invoiceDueDate ? formatIsoHr(period.invoiceDueDate) : "—"}</td>
                    <td>{period.payoutDocumentDate ? formatIsoHr(period.payoutDocumentDate) : "—"}</td>
                    <td>{period.salesDocumentNumber ?? "—"}<span>{period.salesDocumentDate ? formatIsoHr(period.salesDocumentDate) : ""}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {active === "narudzbe" ? (
        <>
          <h2 className="wolt-section">Narudžbe po razdoblju</h2>
          <p className="lead">Narudžbe nemaju osobne podatke kupca, samo Wolt ID narudžbe, iznos i vrstu dostave.</p>
          <PeriodTable bundle={bundle} periods={bundle.periods} tab="narudzbe" />
          {!selected ? <p className="empty-note">Odaberite razdoblje za popis narudžbi.</p> : (
            <>
              <p className="lead">{selected.brandName} · {formatIsoHr(selected.periodFrom)} – {formatIsoHr(selected.periodTo)} · {orders?.total.toLocaleString("hr-HR") ?? 0} narudžbi</p>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>R.br.</th><th>Datum</th><th>Vrijeme</th><th>Wolt ID</th><th>Wolt+</th><th>Vrsta</th><th>Bruto s PDV-om</th><th>Neto</th></tr></thead>
                  <tbody>
                    {(orders?.orders ?? []).map((order) => (
                      <tr key={order.id}>
                        <td>{order.seq}</td>
                        <td>{formatIsoHr(order.orderDate)}</td>
                        <td>{order.orderTime ?? "—"}</td>
                        <td>{order.woltOrderId ?? "—"}</td>
                        <td>{order.woltPlus ? "Da" : "Ne"}</td>
                        <td>{order.deliveryType ?? "—"}</td>
                        <td>{formatEur(order.valueGross)}</td>
                        <td>{formatEur(order.valueNet)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {orders && orders.total > orders.pageSize ? (
                <p className="lead">
                  {page > 1 ? <Link href={hrefFor(bundle, { tab: "narudzbe", period: selected.id, page: String(page - 1) })}>Prethodna</Link> : null}
                  {" "}Stranica {page}{" "}
                  {page * orders.pageSize < orders.total ? <Link href={hrefFor(bundle, { tab: "narudzbe", period: selected.id, page: String(page + 1) })}>Sljedeća</Link> : null}
                </p>
              ) : null}
            </>
          )}
        </>
      ) : null}

      {active === "obavijesti" ? (
        <>
          <h2 className="wolt-section">Obavijesti o proviziji</h2>
          {bundle.notices.length === 0 ? <p className="empty-note">Nema uvezenih obavijesti o promjeni provizije.</p> : (
            <ol className="wolt-timeline">
              {bundle.notices.map((notice) => (
                <li key={notice.id}>
                  <strong>
                    {notice.rateFromPct !== null && notice.rateToPct !== null ? `${pct(notice.rateFromPct)} → ${pct(notice.rateToPct)}` : (notice.subject ?? "Obavijest")}
                  </strong>
                  <span>{notice.emailDate ? new Date(notice.emailDate).toLocaleString("hr-HR") : ""} {notice.venue ?? ""} {notice.effectiveFromText ?? ""}</span>
                  {notice.menuItem ? <span>{notice.menuItem}</span> : null}
                  {notice.woltPlusChange ? <span>{notice.woltPlusChange}</span> : null}
                  {notice.text ? <p>{notice.text}</p> : null}
                </li>
              ))}
            </ol>
          )}
        </>
      ) : null}

      {active === "napomene" ? (
        <>
          <h2 className="wolt-section">Nedostajuća obračunska razdoblja</h2>
          {bundle.gaps.length === 0 ? <p className="empty-note">Nema zabilježenih rupa u obračunima.</p> : (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Wolt brend</th><th>Brend</th><th>Nedostaje od</th><th>Nedostaje do</th></tr></thead>
                <tbody>
                  {bundle.gaps.map((gap) => (
                    <tr key={gap.id}>
                      <td>{gap.brandWolt}</td>
                      <td>{gap.brand}</td>
                      <td>{formatIsoHr(gap.missingFrom)}</td>
                      <td>{formatIsoHr(gap.missingTo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}

      {selected && active !== "narudzbe" ? (
        <section className="panel wolt-drill">
          <h2>Razdoblje {selected.brandName} · {formatIsoHr(selected.periodFrom)} – {formatIsoHr(selected.periodTo)}</h2>
          <p className="lead">Račun {selected.invoiceDocumentNumber ?? "—"} · neto isplata {formatEur(selected.netPayout)} · <Badge ok={selected.validationOk} /></p>
          <LinesTable lines={bundle.expenseLines.filter((line) => line.periodId === selected.id)} />
          <p className="lead"><Link href={hrefFor(bundle, { tab: "narudzbe", period: selected.id })}>Otvori narudžbe ovog razdoblja</Link></p>
        </section>
      ) : null}
    </div>
  );
}

function Kpis({ kpis }: { kpis: FinanceKpis }) {
  return (
    <div className="stats wolt-kpis wolt-finance-kpis">
      <div className="stat"><span>BRUTO PRODAJA (PRIHOD)</span><strong>{formatEur(kpis.grossSales)}</strong><small>S PDV-om, većinom 13 %</small></div>
      <div className="stat"><span>PROVIZIJA BEZ PDV-A</span><strong>{formatEur(kpis.commissionNet)}</strong><small>Osnovica Wolt računa</small></div>
      <div className="stat"><span>PDV NA PROVIZIJU</span><strong>{formatEur(kpis.commissionVat)}</strong><small>Pretporez 25 %</small></div>
      <div className="stat"><span>PROVIZIJA S PDV-OM</span><strong>{formatEur(kpis.commissionGross)}</strong><small>Točan iznos s računa</small></div>
      <div className="stat"><span>EFEKTIVNA PROVIZIJA</span><strong>{pct(kpis.effectiveCommissionPct)}</strong><small>Neto provizija / bruto prodaja</small></div>
      <div className="stat"><span>OSTALE NAKNADE</span><strong>{formatEur(kpis.otherFeesGross)}</strong><small>Transakcija, marketing, tablet, dodatne, krediti</small></div>
      <div className="stat"><span>UKUPNI RAČUNI WOLTA</span><strong>{formatEur(kpis.woltInvoiceTotalGross)}</strong><small>Rashod s PDV-om</small></div>
      <div className="stat"><span>ISPRAVCI (+/−)</span><strong>{formatEur(kpis.correctionsNet)}</strong><small>+{formatEur(kpis.correctionsAdditions)} / −{formatEur(kpis.correctionsDeductions)}</small></div>
      <div className="stat"><span>NETO ISPLATA</span><strong>{formatEur(kpis.netPayout)}</strong><small>Nakon računa i ispravaka</small></div>
      <div className="stat"><span>BROJ NARUDŽBI</span><strong>{kpis.orderCount.toLocaleString("hr-HR")}</strong><small>Wolt+ {pct(kpis.woltPlusSharePct)}</small></div>
      <div className="stat"><span>PROSJEČNA NARUDŽBA</span><strong>{formatEur(kpis.averageOrder)}</strong><small>Bruto s PDV-om / narudžbe</small></div>
      <div className="stat"><span>WOLT+ UDIO</span><strong>{pct(kpis.woltPlusSharePct)}</strong><small>{kpis.ordersWoltPlus.toLocaleString("hr-HR")} Wolt+ narudžbi</small></div>
    </div>
  );
}

function PeriodTable({ bundle, periods, tab }: { bundle: FinanceBundle; periods: PeriodView[]; tab: string }) {
  if (periods.length === 0) return <p className="empty-note">Nema razdoblja za ovaj filtar.</p>;
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr><th>Razdoblje</th><th>Brend</th><th>Bruto s PDV-om</th><th>Bez PDV-a</th><th>PDV prodaje</th><th>Narudžbe</th><th>Neto isplata</th></tr>
        </thead>
        <tbody>
          {periods.map((period) => (
            <tr key={period.id}>
              <td><Link href={hrefFor(bundle, { tab, period: period.id })}>{formatIsoHr(period.periodFrom)} – {formatIsoHr(period.periodTo)}</Link></td>
              <td>{period.brandName}</td>
              <td>{formatEur(period.grossSales)}</td>
              <td>{formatEur(period.grossSalesNet)}</td>
              <td>{formatEur(period.grossSalesVat)}</td>
              <td>{period.orderCount.toLocaleString("hr-HR")}</td>
              <td>{formatEur(period.netPayout)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LinesTable({ lines, grouped = false }: { lines: FinanceBundle["expenseLines"]; grouped?: boolean }) {
  if (lines.length === 0) return <p className="empty-note">Nema stavki računa.</p>;
  const groups = grouped
    ? [...new Set(lines.map((line) => line.kind))].map((kind) => ({ kind, rows: lines.filter((line) => line.kind === kind) }))
    : [{ kind: "all", rows: lines }];
  return (
    <>
      {groups.map((group) => (
        <div key={group.kind}>
          {grouped ? <h3 className="wolt-section">{kindLabel(group.kind)}</h3> : null}
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Brend</th><th>Razdoblje</th><th>R.br.</th><th>Opis</th><th>Neto</th><th>PDV 25 %</th><th>Bruto</th></tr></thead>
              <tbody>
                {group.rows.map((line) => (
                  <tr key={line.id}>
                    <td>{line.brandName}</td>
                    <td>{formatIsoHr(line.periodFrom)} – {formatIsoHr(line.periodTo)}</td>
                    <td>{line.lineNo}</td>
                    <td>{line.kindLabel}<span>{line.description ?? ""}</span></td>
                    <td>{formatEur(line.net)}</td>
                    <td>{formatEur(line.vat)}</td>
                    <td>{formatEur(line.gross)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </>
  );
}
