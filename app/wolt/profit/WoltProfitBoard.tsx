import Link from "next/link";
import { formatEur, formatHrPct, formatIsoHr } from "@/lib/phase2-rules";

type Board = Awaited<ReturnType<typeof import("@/lib/wolt-profit").loadWoltProfit>>;

export function WoltProfitBoard({ board }: { board: Board }) {
  return (
    <div className="wolt-page">
      <div className="eyebrow">WOLT ZARADA</div>
      <h1 className="page-title">Zarada po brendu i tjednu</h1>
      <p className="lead">Neto Wolt promet iz prodaje artikala s načinom plaćanja Wolt, minus provizija i naknade iz obračuna, minus teoretski food cost iz receptura. Iznosi su bez PDV-a. <Link href="/wolt/financije">Wolt financije</Link></p>
      <form className="inline-form wolt-filters" method="get">
        <label>Tjedan<input type="date" name="week" defaultValue={board.weekFrom} /></label>
        <label>Brend
          <select name="brand" defaultValue={board.brandId ?? ""}>
            <option value="">Svi brendovi</option>
            {board.brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
          </select>
        </label>
        <button className="primary" type="submit">Prikaži</button>
      </form>
      <p className="lead">{formatIsoHr(board.weekFrom)} – {formatIsoHr(board.weekTo)}</p>
      {board.alerts.length > 0 ? (
        <ul className="alert-list">
          {board.alerts.map((alert) => <li key={alert.message} className="alert-item">{alert.message}</li>)}
        </ul>
      ) : <p className="lead">Nema alarma promjene provizije iznad {board.settings.commissionAlertPp.toLocaleString("hr-HR")} p.p.</p>}
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Brend</th>
              <th>Neto Wolt</th>
              <th>Provizija</th>
              <th>Naknade</th>
              <th>Food cost</th>
              <th>Doprinos</th>
            </tr>
          </thead>
          <tbody>
            {board.rows.map((row) => (
              <tr key={row.brandId}>
                <td>{row.brandName}</td>
                <td>{formatEur(row.netRevenue)}</td>
                <td>{formatEur(row.commissionNet)}<span>{formatHrPct(row.commissionPct)}</span></td>
                <td>{formatEur(row.feesNet)}</td>
                <td>{formatEur(row.foodCostNet)}</td>
                <td>{formatEur(row.contribution)}<span>{formatHrPct(row.contributionPct)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {board.notices.length > 0 ? (
        <section className="history">
          <h2>Obavijesti o proviziji</h2>
          <ul>
            {board.notices.map((notice) => (
              <li key={notice.id}>{notice.venue || "Wolt"} · {notice.subject || "promjena provizije"} {notice.rateFromPct ? `${notice.rateFromPct} % → ${notice.rateToPct} %` : ""}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
