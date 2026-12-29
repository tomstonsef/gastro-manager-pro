import { formatEur, formatHrPct, formatIsoHr } from "@/lib/food-cost-rules";

type Summary = Awaited<ReturnType<typeof import("@/lib/phase3").loadWeeklyAlerts>>;

export function WeeklyAlertsBoard({ summary }: { summary: Summary }) {
  return (
    <div className="wolt-page">
      <div className="eyebrow">PONEDJELJAK</div>
      <h1 className="page-title">Tjedni sažetak i iznimke</h1>
      <p className="lead">
        Prošli tjedan {formatIsoHr(summary.week.from)} – {formatIsoHr(summary.week.to)}. Iznosi su neto, bez PDV-a.
        Isti podaci idu na <code>GET /api/weekly-alerts</code>.
      </p>
      {summary.result ? (
        <div className="stats wolt-finance-kpis">
          <div className="stat"><span>PRIHOD</span><strong>{formatEur(summary.result.revenue)}</strong><small>bez PDV-a</small></div>
          <div className="stat"><span>RASHOD</span><strong>{formatEur(summary.result.expense)}</strong><small>bez PDV-a</small></div>
          <div className="stat"><span>REZULTAT</span><strong>{formatEur(summary.result.result)}</strong><small>bez PDV-a</small></div>
          <div className="stat"><span>RAD %</span><strong>{formatHrPct(summary.result.labourPct)}</strong><small>cilj {formatHrPct(summary.settings.labourTargetPct)}</small></div>
        </div>
      ) : <p className="empty-note">Tjedni rezultat još nije dostupan.</p>}
      <h2 className="wolt-section">Iznimke</h2>
      <div className="stack">
        <article className="panel">
          <strong>Food cost odstupanje</strong>
          {summary.exceptions.foodCostVariance ? (
            <span>{formatEur(summary.exceptions.foodCostVariance.varianceEur)} · {summary.exceptions.foodCostVariance.overThreshold ? "iznad praga" : "unutar praga"}</span>
          ) : <span>Nema podataka food costa za tjedan.</span>}
        </article>
        <article className="panel">
          <strong>Udio rada</strong>
          <span>{summary.exceptions.labour.overTarget ? "Iznad cilja" : "Unutar cilja ili nema postotka"} · {formatHrPct(summary.exceptions.labour.labourPct)}</span>
        </article>
        <article className="panel">
          <strong>Poskupljenja dobavljača</strong>
          {summary.exceptions.supplierPriceIncreases.length === 0 ? <span>Nema skokova iznad praga.</span> : summary.exceptions.supplierPriceIncreases.map((row) => (
            <span key={`${row.articleName}-${row.date}`}>{row.articleName} · {row.supplierName} · {formatHrPct(row.changePct)}</span>
          ))}
        </article>
        <article className="panel">
          <strong>Wolt provizija</strong>
          {summary.exceptions.woltCommissionChanges.length === 0 ? <span>Nema zabilježene promjene.</span> : summary.exceptions.woltCommissionChanges.map((row, index) => (
            <span key={`${row.brand}-${index}`}>{row.brand}: {row.detail}</span>
          ))}
        </article>
        <article className="panel">
          <strong>Otpad</strong>
          {summary.exceptions.waste ? (
            <span>{formatEur(summary.exceptions.waste.estimatedNet)} bez PDV-a · {summary.exceptions.waste.source === "waste_log" ? "dnevnik otpada" : "skladišni otpis"}</span>
          ) : <span>Nema podataka o otpadu.</span>}
        </article>
        <article className="panel">
          <strong>Zakon o radu</strong>
          {summary.exceptions.labourWarnings.length === 0 ? <span>Nema upozorenja za tjedan.</span> : summary.exceptions.labourWarnings.map((row, index) => (
            <span key={`${row.code}-${index}`}>{row.fullName}: {row.message}</span>
          ))}
        </article>
      </div>
    </div>
  );
}
