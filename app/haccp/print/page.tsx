import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { haccpExportBundle } from "@/lib/haccp";
import {
  HACCP_CHECKLIST_LABELS,
  HACCP_DELIVERY_LABELS,
  HACCP_SLOT_LABELS,
  currentMonthRange,
  formatTempRange,
} from "@/lib/haccp-rules";
import { zagrebDay } from "@/lib/ops-rules";
import { canExportHaccp } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function HaccpPrintPage({
  searchParams,
}: {
  searchParams: Promise<{ locationId?: string; from?: string; to?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!canExportHaccp(user.role)) redirect("/haccp");
  const query = await searchParams;
  const month = currentMonthRange(zagrebDay(new Date()));
  const from = query.from && /^\d{4}-\d{2}-\d{2}$/.test(query.from) ? query.from : month.from;
  const to = query.to && /^\d{4}-\d{2}-\d{2}$/.test(query.to) ? query.to : month.to;
  const bundle = await haccpExportBundle(user, { locationId: query.locationId, from, to });
  return (
    <main className="haccp-print">
      <header>
        <p className="eyebrow">SANITARNA INSPEKCIJA · DIRH</p>
        <h1>{bundle.companyName}</h1>
        <p>{bundle.location ? `${bundle.location.name}${bundle.location.address ? ` · ${bundle.location.address}` : ""}` : "Sve lokacije"}</p>
        <p>HACCP evidencija {from} – {to}</p>
      </header>
      <h2>Uređaji i CCP rasponi</h2>
      <table>
        <thead><tr><th>Uređaj</th><th>Raspon</th><th>Aktivan</th></tr></thead>
        <tbody>
          {bundle.equipment.map((row) => (
            <tr key={row.id}><td>{row.name}</td><td>{formatTempRange(row.minTempC === null ? null : Number(row.minTempC), row.maxTempC === null ? null : Number(row.maxTempC))}</td><td>{row.isActive ? "Da" : "Ne"}</td></tr>
          ))}
        </tbody>
      </table>
      <h2>Matrica temperatura</h2>
      <table>
        <thead><tr><th>Datum</th><th>Termin</th><th>Uređaj</th><th>°C</th><th>Korektivna mjera</th><th>Upisao</th></tr></thead>
        <tbody>
          {bundle.temps.map((row) => (
            <tr key={row.id} className={row.outOfRange ? "alert" : undefined}>
              <td>{row.logDate.toISOString().slice(0, 10)}</td>
              <td>{HACCP_SLOT_LABELS[row.slot]}</td>
              <td>{row.equipment.name}</td>
              <td>{Number(row.temperatureC).toLocaleString("hr-HR")}</td>
              <td>{row.correctiveAction ?? (row.outOfRange ? "Izvan raspona" : "—")}</td>
              <td>{row.recordedBy?.fullName ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Prijem robe</h2>
      <table>
        <thead><tr><th>Dobavljač</th><th>Namirnica</th><th>°C</th><th>Odluka</th><th>Korektivna mjera</th></tr></thead>
        <tbody>
          {bundle.deliveries.map((row) => (
            <tr key={row.id}>
              <td>{row.supplierName}</td>
              <td>{row.foodCategory}</td>
              <td>{row.receivedTempC === null ? "—" : Number(row.receivedTempC).toLocaleString("hr-HR")}</td>
              <td>{HACCP_DELIVERY_LABELS[row.decision]}</td>
              <td>{row.correctiveAction ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Check-liste smjene</h2>
      {bundle.checklists.map((run) => (
        <section key={run.id}>
          <h3>{run.runDate.toISOString().slice(0, 10)} · {HACCP_CHECKLIST_LABELS[run.kind]} · {run.location.name}</h3>
          <ul>
            {run.items.map((item) => <li key={item.id}>{item.checked ? "☑" : "☐"} {item.label}{item.note ? ` — ${item.note}` : ""}</li>)}
          </ul>
        </section>
      ))}
      <p className="print-hint">Za PDF koristite ispis preglednika (Ctrl+P / Cmd+P).</p>
    </main>
  );
}
