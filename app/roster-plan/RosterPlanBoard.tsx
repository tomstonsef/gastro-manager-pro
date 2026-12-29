"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { formatEur, formatHrPct, formatIsoHr } from "@/lib/phase2-rules";

type Board = Awaited<ReturnType<typeof import("@/lib/roster-plan").loadRosterPlan>>;

export function RosterPlanBoard({ board }: { board: Board }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    const response = await fetch("/api/phase2/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        labourTargetPct: String(form.get("labourTargetPct") ?? ""),
        employerContributionPct: String(form.get("employerContributionPct") ?? ""),
        monthlyHours: String(form.get("monthlyHours") ?? ""),
        weeklyHourLimit: String(form.get("weeklyHourLimit") ?? ""),
        yearlyOvertimeLimit: String(form.get("yearlyOvertimeLimit") ?? ""),
        collectiveAgreementOvertime: form.get("collectiveAgreementOvertime") === "on",
        orderHorizonDays: String(form.get("orderHorizonDays") ?? ""),
        commissionAlertPp: String(form.get("commissionAlertPp") ?? ""),
      }),
    });
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(result.error || "Spremanje nije uspjelo.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="wolt-page">
      <div className="eyebrow">RASPORED I PROGNOZA</div>
      <h1 className="page-title">Planirani sati i trošak rada</h1>
      <p className="lead">Iznosi su neto prihod bez PDV-a. Trošak rada je satnica poslodavca iz ugovorene plaće i doprinosa, ili iz mjesečnog unosa plaća. Ciljani udio rada zadano je 30 %. Upozorenja Zakona o radu ne blokiraju raspored. Evidencija ostaje po Pravilniku NN 55/24.</p>
      <form className="inline-form wolt-filters" method="get">
        <label>Tjedan<input type="date" name="week" defaultValue={board.week} /></label>
        <label>Objekt
          <select name="location" defaultValue={board.locationId ?? ""}>
            <option value="">Cijela tvrtka</option>
            {board.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
        </label>
        <button className="primary" type="submit">Prikaži</button>
      </form>
      <p className="lead">{formatIsoHr(board.week)} – {formatIsoHr(board.to)} · <Link href="/schedule">Raspored</Link> · <Link href="/forecast">Prognoza</Link></p>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Dan</th>
              <th>Sati</th>
              <th>Trošak rada</th>
              <th>Prognoza bez PDV-a</th>
              <th>Udio rada</th>
            </tr>
          </thead>
          <tbody>
            {board.days.map((day) => (
              <tr key={day.date} className={day.overTarget ? "low-row" : undefined}>
                <td>{formatIsoHr(day.date)}</td>
                <td>{day.plannedHours.toLocaleString("hr-HR")} h</td>
                <td>{formatEur(day.plannedLabourCost)}{day.missingWageCount > 0 ? <span>{day.missingWageCount} smjena bez plaće</span> : null}</td>
                <td>{formatEur(day.forecastNet)}</td>
                <td>{formatHrPct(day.labourPct)}{day.overTarget ? ` · iznad ${day.targetPct.toLocaleString("hr-HR")} %` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section className="history">
        <h2>Upozorenja Zakona o radu</h2>
        {board.warnings.length === 0 ? <p className="empty-note">Nema upozorenja za ovaj tjedan.</p> : (
          <ul className="alert-list">
            {board.warnings.map((warning, index) => (
              <li key={`${warning.userId}-${warning.code}-${index}`} className="alert-item">{warning.message}</li>
            ))}
          </ul>
        )}
      </section>
      <form className="employee-form" onSubmit={onSettings}>
        <h2>Postavke</h2>
        <label>Ciljani udio rada (%)<input name="labourTargetPct" defaultValue={String(board.settings.labourTargetPct)} inputMode="decimal" /></label>
        <label>Doprinos poslodavca (%)<input name="employerContributionPct" defaultValue={String(board.settings.employerContributionPct)} inputMode="decimal" /></label>
        <label>Mjesečni sati za satnicu<input name="monthlyHours" defaultValue={String(board.settings.monthlyHours)} inputMode="decimal" /></label>
        <label>Najviše sati tjedno<input name="weeklyHourLimit" defaultValue={String(board.settings.weeklyHourLimit)} inputMode="decimal" /></label>
        <label>Najviše prekovremenih godišnje<input name="yearlyOvertimeLimit" defaultValue={String(board.settings.yearlyOvertimeLimit)} /></label>
        <label className="check"><input type="checkbox" name="collectiveAgreementOvertime" defaultChecked={board.settings.collectiveAgreementOvertime} /> Kolektivni ugovor dopušta do 250 h prekovremenih</label>
        <label>Horizont narudžbe (dani)<input name="orderHorizonDays" defaultValue={String(board.settings.orderHorizonDays)} /></label>
        <label>Alarm promjene provizije (p.p.)<input name="commissionAlertPp" defaultValue={String(board.settings.commissionAlertPp)} inputMode="decimal" /></label>
        {error ? <div className="form-error">{error}</div> : null}
        <button className="primary setup-submit" disabled={busy} type="submit">{busy ? "Spremam…" : "Spremi postavke"}</button>
      </form>
    </div>
  );
}
