import Link from "next/link";
import { formatEur, formatHrPct, formatIsoHr } from "@/lib/food-cost-rules";

type Report = Awaited<ReturnType<typeof import("@/lib/food-cost").loadFoodCostReport>>;

export function FoodCostBoard({ report }: { report: Report }) {
  const exportHref = `/api/food-cost/export?grain=${report.grain}&date=${report.from}${report.locationId ? `&location=${report.locationId}` : ""}${report.brandId ? `&brand=${report.brandId}` : ""}`;
  return (
    <div className="wolt-page">
      <div className="eyebrow">FOOD COST</div>
      <div className="wolt-heading">
        <div>
          <h1 className="page-title">Teoretski i stvarni food cost</h1>
          <p className="lead">Svi iznosi su bez PDV-a. Teoretski trošak je prodana količina × trošak recepture. Stvarni trošak je neto nabava, korigirana promjenom zalihe kad postoje zaključene inventure.</p>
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
      <p className="lead">{formatIsoHr(report.from)} – {formatIsoHr(report.to)}</p>
      <div className="stats wolt-finance-kpis">
        <div className="stat"><span>PRODAJA NETO</span><strong>{formatEur(report.salesNet)}</strong><small>bez PDV-a</small></div>
        <div className="stat"><span>TEORETSKI</span><strong>{formatEur(report.theoreticalCost)}</strong><small>{formatHrPct(report.theoreticalPct)}</small></div>
        <div className="stat"><span>STVARNI</span><strong>{formatEur(report.actualCost)}</strong><small>{formatHrPct(report.actualPct)}</small></div>
        <div className="stat"><span>ODSTUPANJE</span><strong>{formatEur(report.varianceEur)}</strong><small>{report.variancePp === null ? "—" : `${report.variancePp.toLocaleString("hr-HR")} p.p.`}</small></div>
      </div>
      <p className="lead">Nabava neto {formatEur(report.purchasesNet)}. {report.hasStock ? `Promjena zalihe ${formatEur(report.stockChange)}.` : "Nema dvije zaključene inventure za korekciju zalihe."} Otpad bez PDV-a {formatEur(report.wasteNet ?? 0)}. {report.hasStock ? "Otpad je već u korekciji zalihe." : `Neobjašnjeno odstupanje nakon otpada ${formatEur(report.unexplainedVarianceEur ?? report.varianceEur)}.`} Mapirano {report.mappedQty}, nemapirano {report.unmappedQty}.</p>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Grupa namirnica</th><th>Teoretski bez PDV-a</th><th>Stvarni bez PDV-a</th><th>Odstupanje</th></tr></thead>
          <tbody>
            {report.groups.map((row) => (
              <tr key={row.group}>
                <td>{row.group}</td>
                <td>{formatEur(row.theoretical)}</td>
                <td>{formatEur(row.actual)}</td>
                <td>{formatEur(row.variance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="lead"><Link href="/item-sales">Mapiranje artikala</Link> · <Link href="/recipes">Recepture</Link></p>
    </div>
  );
}
