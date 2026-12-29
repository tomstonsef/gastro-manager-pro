import { formatEur, formatHrPct, formatIsoHr } from "@/lib/food-cost-rules";
import { MENU_QUADRANT_LABELS } from "@/lib/phase3-rules";

type Report = Awaited<ReturnType<typeof import("@/lib/phase3").loadMenuEngineering>>;

export function MenuEngineeringBoard({ report }: { report: Report }) {
  const exportHref = `/api/menu-engineering/export?grain=${report.grain}&date=${report.from}${report.locationId ? `&location=${report.locationId}` : ""}${report.brandId ? `&brand=${report.brandId}` : ""}`;
  return (
    <div className="wolt-page">
      <div className="eyebrow">MENU ENGINEERING</div>
      <div className="wolt-heading">
        <div>
          <h1 className="page-title">Zvijezde, radni konji, zagonetke i psi</h1>
          <p className="lead">Popularnost je prodana količina. Marža doprinosa je neto cijena minus trošak recepture. Iznosi su bez PDV-a. Prag je prosjek jela s prodajom u razdoblju {formatIsoHr(report.from)} – {formatIsoHr(report.to)}.</p>
        </div>
        <div className="wolt-heading-actions">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="primary setup-link" href={exportHref}>Izvoz u Excel (.xlsx)</a>
        </div>
      </div>
      <form className="inline-form wolt-filters" method="get">
        <label>Razdoblje
          <select name="grain" defaultValue={report.grain}>
            <option value="week">Tjedan</option>
            <option value="month">Mjesec</option>
          </select>
        </label>
        <label>Datum<input type="date" name="date" defaultValue={report.from} /></label>
        <label>Objekt
          <select name="location" defaultValue={report.locationId ?? ""}>
            <option value="">Cijela tvrtka</option>
            {report.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
        </label>
        <label>Brend
          <select name="brand" defaultValue={report.brandId ?? ""}>
            <option value="">Svi brendovi</option>
            {report.brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
          </select>
        </label>
        <button className="primary" type="submit">Prikaži</button>
      </form>
      <div className="stats wolt-finance-kpis">
        <div className="stat"><span>ZVIJEZDE</span><strong>{report.counts.STAR}</strong><small>visoka prodaja, visoka marža</small></div>
        <div className="stat"><span>RADNI KONJI</span><strong>{report.counts.PLOWHORSE}</strong><small>visoka prodaja, niska marža</small></div>
        <div className="stat"><span>ZAGONETKE</span><strong>{report.counts.PUZZLE}</strong><small>niska prodaja, visoka marža</small></div>
        <div className="stat"><span>PSI</span><strong>{report.counts.DOG}</strong><small>niska prodaja, niska marža</small></div>
      </div>
      <p className="lead">Prodaja mapiranih jela: {formatEur(report.salesNet)} bez PDV-a. Nemapirana količina: {report.unmappedQty.toLocaleString("hr-HR")}.</p>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Jelo</th>
              <th>Količina</th>
              <th>Prodaja bez PDV-a</th>
              <th>Marža bez PDV-a</th>
              <th>Kvadrant</th>
              <th>Preporuka</th>
            </tr>
          </thead>
          <tbody>
            {report.items.map((item) => (
              <tr key={item.recipeId}>
                <td>{item.name}<span>{item.brandName}</span></td>
                <td>{item.quantity.toLocaleString("hr-HR")}<span>{formatHrPct(item.popularityShare)} udjela</span></td>
                <td>{formatEur(item.salesNet)}</td>
                <td>{item.contributionMargin === null ? "—" : formatEur(item.contributionMargin)}<span>trošak {formatEur(item.portionCost)}</span></td>
                <td>{item.quadrant ? MENU_QUADRANT_LABELS[item.quadrant] : "—"}</td>
                <td>{item.recommendation}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
