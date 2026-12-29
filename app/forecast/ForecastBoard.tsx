import { formatEur, formatHrPct, formatIsoHr } from "@/lib/phase2-rules";
import { weekdayLabel } from "@/lib/labour-law";

type Board = Awaited<ReturnType<typeof import("@/lib/forecast").loadForecastBoard>>;

export function ForecastBoard({ board }: { board: Board }) {
  return (
    <div className="wolt-page">
      <div className="eyebrow">PROGNOZA PRODAJE</div>
      <h1 className="page-title">Dnevna prognoza po objektu</h1>
      <p className="lead">Iznosi su neto, bez PDV-a. {board.model} Wolt narudžbe dopunjuju dan samo ako za taj dan nema Remaris prometa, da se prodaja ne zbroji dvaput.</p>
      <form className="inline-form wolt-filters" method="get">
        <label>Od<input type="date" name="from" defaultValue={board.from} /></label>
        <label>Do<input type="date" name="to" defaultValue={board.to} /></label>
        <label>Objekt
          <select name="location" defaultValue={board.locationId ?? ""}>
            <option value="">Cijela tvrtka</option>
            {board.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
        </label>
        <label>Satnica Wolt<input type="date" name="hourDate" defaultValue={board.hourDate ?? ""} /></label>
        <button className="primary" type="submit">Prikaži</button>
      </form>
      <div className="stats wolt-finance-kpis">
        <div className="stat"><span>MAPE</span><strong>{formatHrPct(board.accuracy.mape)}</strong><small>{board.accuracy.comparedDays} dana s prometom</small></div>
        <div className="stat"><span>PRISTRNOST</span><strong>{board.accuracy.bias === null ? "—" : formatEur(board.accuracy.bias)}</strong><small>prognoza − stvarno</small></div>
        <div className="stat"><span>POVIJEST</span><strong>{board.historyDays.toLocaleString("hr-HR")}</strong><small>dana prije razdoblja</small></div>
      </div>
      {board.historyDays === 0 ? <p className="empty-note">Nema povijesti Remaris prometa. Uvezite dnevni promet za 2026. na tjednom rezultatu.</p> : null}
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Dan</th>
              <th>Prognoza bez PDV-a</th>
              <th>Stvarno bez PDV-a</th>
              <th>Wolt udio</th>
              <th>Osnova</th>
            </tr>
          </thead>
          <tbody>
            {board.points.map((point) => (
              <tr key={point.date}>
                <td>{formatIsoHr(point.date)} · {weekdayLabel(point.date)}{point.holiday ? ` · ${point.holiday}` : ""}{point.touristSeason ? " · sezona" : ""}</td>
                <td>{formatEur(point.forecastNet)}</td>
                <td>{point.actualNet === null ? "—" : formatEur(point.actualNet)}</td>
                <td>{point.woltNet === null ? "—" : formatEur(point.woltNet)}</td>
                <td>
                  isti dan {formatEur(point.weekdayBase)}
                  <span>mjesec ×{point.monthIndex.toLocaleString("hr-HR")} · praznik ×{point.holidayIndex.toLocaleString("hr-HR")} · sezona ×{point.touristIndex.toLocaleString("hr-HR")}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {board.hourly ? (
        <section className="history">
          <h2>Wolt po satu · {board.hourDate ? formatIsoHr(board.hourDate) : ""}</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Sat</th><th>Neto bez PDV-a</th><th>Udio</th></tr></thead>
              <tbody>
                {board.hourly.filter((row) => row.net > 0).map((row) => (
                  <tr key={row.hour}><td>{String(row.hour).padStart(2, "0")}:00</td><td>{formatEur(row.net)}</td><td>{formatHrPct(row.sharePct)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <p className="lead">Satna prognoza Wolta prikazuje se kad narudžbe imaju vrijeme.</p>
      )}
    </div>
  );
}
