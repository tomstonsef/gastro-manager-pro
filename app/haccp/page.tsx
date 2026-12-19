import Link from "next/link";
import { redirect } from "next/navigation";
import {
  addPresetAction,
  deleteDeliveryAction,
  deleteEquipmentAction,
  deleteTempAction,
  saveChecklistRunAction,
  saveChecklistTemplateAction,
  saveDeliveryAction,
  saveEquipmentAction,
} from "@/app/haccp/actions";
import { HaccpTempForm } from "@/app/haccp/HaccpTempForm";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import {
  haccpLocations,
  listChecklistTemplates,
  listDeliveries,
  listEquipment,
  listTempLogs,
  loadChecklistRun,
} from "@/lib/haccp";
import {
  HACCP_CATEGORY_LABELS,
  HACCP_CHECKLIST_KINDS,
  HACCP_CHECKLIST_LABELS,
  HACCP_DELIVERY_LABELS,
  HACCP_EQUIPMENT_CATEGORIES,
  HACCP_EQUIPMENT_PRESETS,
  HACCP_SLOT_LABELS,
  HACCP_TEMP_SLOTS,
  checklistProgress,
  currentMonthRange,
  formatTempRange,
  isHaccpChecklistKind,
  isHaccpSlot,
} from "@/lib/haccp-rules";
import { zagrebDay } from "@/lib/ops-rules";
import { canExportHaccp, canManageHaccp } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function HaccpPage({
  searchParams,
}: {
  searchParams: Promise<{ locationId?: string; tab?: string; date?: string; slot?: string; kind?: string; error?: string; saved?: string; from?: string; to?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const locations = await haccpLocations(user);
    const locationId = query.locationId && locations.some((row) => row.id === query.locationId) ? query.locationId : locations[0]?.id;
    if (!locationId) {
      return (
        <AppShell user={user} active="haccp" crumb="HACCP">
          <h1 className="page-title">HACCP dnevnik</h1>
          <p className="empty-note">Nema aktivne lokacije u vašem opsegu.</p>
        </AppShell>
      );
    }
    const today = zagrebDay(new Date());
    const tab = query.tab === "prijem" || query.tab === "liste" || query.tab === "uredaji" || query.tab === "izvoz" ? query.tab : "temperature";
    const dateIso = query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : today;
    const slot = query.slot && isHaccpSlot(query.slot) ? query.slot : "MORNING";
    const kind = query.kind && isHaccpChecklistKind(query.kind) ? query.kind : "OPENING";
    const manager = canManageHaccp(user.role);
    const month = currentMonthRange(today);
    const from = query.from && /^\d{4}-\d{2}-\d{2}$/.test(query.from) ? query.from : month.from;
    const to = query.to && /^\d{4}-\d{2}-\d{2}$/.test(query.to) ? query.to : month.to;
    const locked = !manager && dateIso !== today;
    const [equipment, temps, deliveries, templates, checklist] = await Promise.all([
      listEquipment(user, locationId),
      listTempLogs(user, { locationId, from: dateIso, to: dateIso, slot }),
      listDeliveries(user, { locationId, from, to }),
      listChecklistTemplates(user, locationId),
      loadChecklistRun(user, locationId, kind, dateIso),
    ]);
    const active = equipment.filter((row) => row.isActive);
    const href = (next: Record<string, string>) => {
      const params = new URLSearchParams({ locationId, tab, date: dateIso, slot, kind, ...next });
      return `/haccp?${params.toString()}`;
    };
    return (
      <AppShell user={user} active="haccp" crumb="HACCP">
        <div className="eyebrow">HACCP</div>
        <h1 className="page-title">Dnevnik i check-liste smjene</h1>
        <p className="lead">Temperature CCP točaka, prijem robe i check-liste otvaranja, zatvaranja i tjednog čišćenja.</p>
        {query.error ? <div className="form-error">{query.error}</div> : null}
        {query.saved === "1" ? <div className="form-ok">Spremljeno.</div> : null}
        <form className="inline-form" method="get">
          <input type="hidden" name="tab" value={tab} />
          <select name="locationId" defaultValue={locationId}>
            {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
          <button className="primary" type="submit">Prikaži</button>
        </form>
        <nav className="subnav" aria-label="HACCP kartice">
          <Link className={tab === "temperature" ? "active" : undefined} href={href({ tab: "temperature" })}>Temperature</Link>
          <Link className={tab === "prijem" ? "active" : undefined} href={href({ tab: "prijem" })}>Prijem robe</Link>
          <Link className={tab === "liste" ? "active" : undefined} href={href({ tab: "liste" })}>Check-liste</Link>
          {manager ? <Link className={tab === "uredaji" ? "active" : undefined} href={href({ tab: "uredaji" })}>Uređaji</Link> : null}
          {canExportHaccp(user.role) ? <Link className={tab === "izvoz" ? "active" : undefined} href={href({ tab: "izvoz" })}>Izvoz DIRH</Link> : null}
        </nav>

        {tab === "temperature" ? (
          <section>
            <form className="inline-form" method="get">
              <input type="hidden" name="locationId" value={locationId} />
              <input type="hidden" name="tab" value="temperature" />
              <input type="date" name="date" defaultValue={dateIso} />
              <select name="slot" defaultValue={slot}>
                {HACCP_TEMP_SLOTS.map((value) => <option key={value} value={value}>{HACCP_SLOT_LABELS[value]}</option>)}
              </select>
              <button className="primary" type="submit">Učitaj</button>
            </form>
            <HaccpTempForm
              locationId={locationId}
              logDate={dateIso}
              slot={slot}
              locked={locked}
              devices={active.map((device) => {
                const existing = temps.find((row) => row.equipmentId === device.id);
                return {
                  id: device.id,
                  name: device.name,
                  minTempC: device.minTempC === null ? null : Number(device.minTempC),
                  maxTempC: device.maxTempC === null ? null : Number(device.maxTempC),
                  existing: existing ? { temperatureC: Number(existing.temperatureC), correctiveAction: existing.correctiveAction } : null,
                };
              })}
            />
            <div className="table-wrap" style={{ marginTop: 18 }}>
              <table className="data-table">
                <thead><tr><th>Uređaj</th><th>°C</th><th>Status</th><th>Upisao</th><th></th></tr></thead>
                <tbody>
                  {temps.map((row) => (
                    <tr key={row.id} className={row.outOfRange ? "overdue-row" : undefined}>
                      <td>{row.equipment.name}<span>{HACCP_SLOT_LABELS[row.slot]}</span></td>
                      <td>{Number(row.temperatureC).toLocaleString("hr-HR")}</td>
                      <td>{row.outOfRange ? row.correctiveAction || "Izvan raspona" : "U rasponu"}</td>
                      <td>{row.recordedBy?.fullName ?? "—"}</td>
                      <td>{manager ? <form action={deleteTempAction}><input type="hidden" name="id" value={row.id} /><input type="hidden" name="locationId" value={locationId} /><button className="text-button" type="submit">Obriši</button></form> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {tab === "prijem" ? (
          <section>
            <form className="employee-form" action={saveDeliveryAction}>
              <input type="hidden" name="locationId" value={locationId} />
              <label>Dobavljač<input name="supplierName" required minLength={2} /></label>
              <label>Kategorija namirnice<input name="foodCategory" required minLength={2} placeholder="npr. meso, mliječno, riba" /></label>
              <label>Temperatura prijema °C<input name="receivedTempC" inputMode="decimal" /></label>
              <label className="check"><input type="checkbox" name="packagingOk" value="1" defaultChecked /> Ambalaža ispravna</label>
              <label className="check"><input type="checkbox" name="vehicleHygieneOk" value="1" defaultChecked /> Higijena vozila u redu</label>
              <label className="check"><input type="checkbox" name="expiryChecked" value="1" defaultChecked /> Rok trajanja provjeren</label>
              <label>Odluka
                <select name="decision" defaultValue="ACCEPTED">
                  <option value="ACCEPTED">Prihvaćeno</option>
                  <option value="REJECTED">Odbijeno</option>
                </select>
              </label>
              <label>Korektivna mjera <span className="optional">obavezna ako je isporuka odbijena ili nesukladna</span>
                <textarea name="correctiveAction" />
              </label>
              <button className="primary" type="submit">Spremi prijem</button>
            </form>
            <div className="table-wrap" style={{ marginTop: 18 }}>
              <table className="data-table">
                <thead><tr><th>Dobavljač</th><th>Namirnica</th><th>Odluka</th><th>Upisao</th><th></th></tr></thead>
                <tbody>
                  {deliveries.map((row) => (
                    <tr key={row.id}>
                      <td>{row.supplierName}<span>{row.location.name}</span></td>
                      <td>{row.foodCategory}{row.receivedTempC !== null ? ` · ${Number(row.receivedTempC).toLocaleString("hr-HR")} °C` : ""}</td>
                      <td>{HACCP_DELIVERY_LABELS[row.decision]}{row.correctiveAction ? ` · ${row.correctiveAction}` : ""}</td>
                      <td>{row.recordedBy?.fullName ?? "—"}</td>
                      <td>{manager ? <form action={deleteDeliveryAction}><input type="hidden" name="id" value={row.id} /><input type="hidden" name="locationId" value={locationId} /><button className="text-button" type="submit">Obriši</button></form> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {tab === "liste" ? (
          <section>
            <nav className="subnav">
              {HACCP_CHECKLIST_KINDS.map((value) => (
                <Link key={value} className={kind === value ? "active" : undefined} href={href({ tab: "liste", kind: value })}>{HACCP_CHECKLIST_LABELS[value]}</Link>
              ))}
            </nav>
            {(() => {
              const items = checklist.run?.items.length ? checklist.run.items : checklist.template.items.map((item) => ({ id: item.id, itemId: item.id, label: item.label, checked: false, note: null }));
              const progress = checklistProgress(items);
              return (
                <form className="employee-form" action={saveChecklistRunAction}>
                  <input type="hidden" name="locationId" value={locationId} />
                  <input type="hidden" name="kind" value={kind} />
                  <input type="hidden" name="dateIso" value={dateIso} />
                  <p className="lead">{checklist.template.title} · {progress.done}/{progress.total} ({progress.percent}%)</p>
                  <div className="haccp-progress"><span style={{ width: `${progress.percent}%` }} /></div>
                  {items.map((item, index) => (
                    <label className="check haccp-check-item" key={`${item.label}-${index}`}>
                      <input type="hidden" name="itemId" value={"itemId" in item && item.itemId ? item.itemId : item.id} />
                      <input type="hidden" name="itemLabel" value={item.label} />
                      <input type="checkbox" name={`checked-${index}`} value="1" defaultChecked={item.checked} disabled={locked && kind !== "WEEKLY_CLEANING"} />
                      {item.label}
                      <input name={`note-${index}`} defaultValue={item.note ?? ""} placeholder="Bilješka" />
                    </label>
                  ))}
                  <label>Bilješka smjene<textarea name="notes" defaultValue={checklist.run?.notes ?? ""} /></label>
                  {checklist.run?.recordedBy ? <p className="empty-note">Zadnji upis: {checklist.run.recordedBy.fullName}</p> : null}
                  <button className="primary" type="submit">Spremi check-listu</button>
                </form>
              );
            })()}
            {manager ? templates.map((template) => (
              <form className="employee-form" action={saveChecklistTemplateAction} key={template.id} style={{ marginTop: 16 }}>
                <input type="hidden" name="locationId" value={locationId} />
                <input type="hidden" name="kind" value={template.kind} />
                <label>Naziv predloška<input name="title" defaultValue={template.title} /></label>
                <label>Stavke, jedna po retku<textarea name="items" defaultValue={template.items.map((item) => item.label).join("\n")} /></label>
                <button className="primary" type="submit">Spremi predložak {HACCP_CHECKLIST_LABELS[template.kind]}</button>
              </form>
            )) : null}
          </section>
        ) : null}

        {tab === "uredaji" && manager ? (
          <section>
            <div className="haccp-presets">
              {HACCP_EQUIPMENT_PRESETS.map((preset) => (
                <form action={addPresetAction} key={preset.key}>
                  <input type="hidden" name="locationId" value={locationId} />
                  <input type="hidden" name="preset" value={preset.key} />
                  <button className="primary" type="submit">{preset.name}</button>
                </form>
              ))}
            </div>
            <form className="employee-form" action={saveEquipmentAction}>
              <input type="hidden" name="locationId" value={locationId} />
              <label>Naziv<input name="name" required minLength={2} /></label>
              <label>Kategorija
                <select name="category" defaultValue="FRIDGE">
                  {HACCP_EQUIPMENT_CATEGORIES.map((value) => <option key={value} value={value}>{HACCP_CATEGORY_LABELS[value]}</option>)}
                </select>
              </label>
              <label>Min °C<input name="minTempC" inputMode="decimal" /></label>
              <label>Max °C<input name="maxTempC" inputMode="decimal" /></label>
              <label className="check"><input type="checkbox" name="isActive" value="1" defaultChecked /> Aktivan</label>
              <button className="primary" type="submit">Dodaj uređaj</button>
            </form>
            <div className="stack">
              {equipment.map((device) => (
                <article className="panel" key={device.id}>
                  <strong>{device.name}</strong>
                  <p>{HACCP_CATEGORY_LABELS[device.category]} · {formatTempRange(device.minTempC === null ? null : Number(device.minTempC), device.maxTempC === null ? null : Number(device.maxTempC))} · {device.isActive ? "aktivan" : "neaktivan"}</p>
                  <form action={deleteEquipmentAction}>
                    <input type="hidden" name="id" value={device.id} />
                    <input type="hidden" name="locationId" value={locationId} />
                    <button className="text-button" type="submit">Obriši</button>
                  </form>
                </article>
              ))}
            </div>
          </section>
        ) : null}

        {tab === "izvoz" && canExportHaccp(user.role) ? (
          <section className="employee-form">
            <p>Zadano je tekući mjesec. Excel sadrži matricu temperatura, korektivne mjere, prijem robe i check-liste. Ispis je pripremljen za sanitarnu inspekciju.</p>
            <form className="inline-form" method="get">
              <input type="hidden" name="locationId" value={locationId} />
              <input type="hidden" name="tab" value="izvoz" />
              <input type="date" name="from" defaultValue={from} />
              <input type="date" name="to" defaultValue={to} />
              <button className="primary" type="submit">Postavi raspon</button>
            </form>
            <p>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a className="primary setup-link" href={`/api/haccp/export?locationId=${locationId}&from=${from}&to=${to}&format=xlsx`}>Preuzmi Excel</a>
            </p>
            <p>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a className="primary setup-link" href={`/api/haccp/export?locationId=${locationId}&from=${from}&to=${to}&format=pdf`}>Preuzmi PDF</a>
            </p>
            <p><Link href={`/haccp/print?locationId=${locationId}&from=${from}&to=${to}`}>Otvori ispis za inspekciju</Link></p>
          </section>
        ) : null}
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="HACCP tablice još nisu u bazi." body="Primijenite migraciju 20261219220000_haccp_compliance prije korištenja dnevnika." />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("haccp", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="HACCP dnevnik treba PostgreSQL." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
