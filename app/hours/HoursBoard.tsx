"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { employeeMayMutateWorkDate } from "@/lib/hours-access";
import { canDeleteTimeEntry } from "@/lib/permissions";
import {
  formatHours,
  formatLong,
  formatSpan,
  type AttendanceDay,
  type AttendanceEmployee,
  type AttendanceLog,
  type AttendanceMark,
  type HoursView,
} from "@/lib/hours-view";

type Draft = {
  id: string | null;
  userId: string;
  employeeName: string;
  date: string;
  locationId: string;
  startTime: string;
  endTime: string;
  kind: "CLOCK" | "OVERTIME";
  note: string;
  canEdit: boolean;
};

const ARROWS: Record<string, [number, number]> = {
  ArrowRight: [0, 1],
  ArrowLeft: [0, -1],
  ArrowDown: [1, 0],
  ArrowUp: [-1, 0],
};

export function HoursBoard({
  view,
  days,
  employees,
  logs,
  marks,
  locations,
  currentUserId,
  canManage,
  today,
  periodLabel,
}: {
  view: HoursView;
  days: AttendanceDay[];
  employees: AttendanceEmployee[];
  logs: AttendanceLog[];
  marks: AttendanceMark[];
  locations: { id: string; name: string }[];
  currentUserId: string;
  canManage: boolean;
  today: string;
  periodLabel: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmingRef = useRef(false);
  const titleId = useId();
  confirmingRef.current = confirming;
  const actor = { id: currentUserId, role: canManage ? "MANAGER" as const : "EMPLOYEE" as const };
  const draftKey = draft ? `${draft.userId}:${draft.date}:${draft.id ?? "new"}` : null;

  const logsByUser = useMemo(() => {
    const map = new Map<string, Map<string, AttendanceLog[]>>();
    for (const log of logs) {
      const row = map.get(log.userId) ?? new Map<string, AttendanceLog[]>();
      const day = row.get(log.date) ?? [];
      day.push(log);
      row.set(log.date, day);
      map.set(log.userId, row);
    }
    return map;
  }, [logs]);
  const markByUser = useMemo(() => {
    const map = new Map<string, Map<string, AttendanceMark["code"]>>();
    for (const mark of marks) {
      const row = map.get(mark.userId) ?? new Map<string, AttendanceMark["code"]>();
      if (!row.has(mark.date)) row.set(mark.date, mark.code);
      map.set(mark.userId, row);
    }
    return map;
  }, [marks]);
  const listed = useMemo(
    () =>
      [...logs].sort((a, b) => {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return a.employeeName.localeCompare(b.employeeName, "hr");
      }),
    [logs],
  );

  useEffect(() => {
    if (!draftKey || !dialogRef.current) return;
    dialogRef.current.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        if (confirmingRef.current) {
          setConfirming(false);
          return;
        }
        setDraft(null);
        setError("");
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const items = [...dialogRef.current.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)")];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [draftKey]);

  useEffect(() => {
    if (!confirming) return;
    cancelRef.current?.focus();
  }, [confirming]);

  function close() {
    if (busy) return;
    setDraft(null);
    setConfirming(false);
    setError("");
  }

  function canEdit(userId: string, date: string) {
    if (!canDeleteTimeEntry(actor, { userId })) return false;
    if (canManage) return true;
    return employeeMayMutateWorkDate(date, today);
  }

  function openCreate(employee: AttendanceEmployee, day: AttendanceDay) {
    if (!canEdit(employee.id, day.date)) return;
    setConfirmId(null);
    setConfirming(false);
    setError("");
    setDraft({
      id: null,
      userId: employee.id,
      employeeName: employee.fullName,
      date: day.date,
      locationId: locations[0]?.id ?? "",
      startTime: "08:00",
      endTime: "16:00",
      kind: "CLOCK",
      note: "",
      canEdit: true,
    });
  }

  function openLog(log: AttendanceLog) {
    const allowed = canEdit(log.userId, log.date);
    if (!allowed && log.userId !== currentUserId) return;
    setConfirmId(null);
    setConfirming(false);
    setError("");
    setDraft({
      id: log.id,
      userId: log.userId,
      employeeName: log.employeeName,
      date: log.date,
      locationId: log.locationId,
      startTime: log.startTime,
      endTime: log.endTime ?? "",
      kind: log.kind,
      note: log.note ?? "",
      canEdit: allowed && !log.open,
    });
  }

  function onGridKeyDown(event: KeyboardEvent<HTMLTableElement>) {
    const delta = ARROWS[event.key];
    if (!delta || !(event.target instanceof HTMLButtonElement)) return;
    const row = Number(event.target.dataset.row);
    const col = Number(event.target.dataset.col);
    if (!Number.isInteger(row) || !Number.isInteger(col)) return;
    const next = event.currentTarget.querySelector<HTMLButtonElement>(`button[data-row="${row + delta[0]}"][data-col="${col + delta[1]}"]`);
    if (!next) return;
    event.preventDefault();
    next.focus();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft?.canEdit) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(draft.id ? `/api/hours/${draft.id}` : "/api/hours", {
        method: draft.id ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          userId: draft.userId,
          locationId: draft.locationId,
          date: draft.date,
          startTime: draft.startTime,
          endTime: draft.endTime,
          kind: draft.kind,
          note: draft.note,
        }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(body?.error ?? "Spremanje nije uspjelo.");
        return;
      }
      setDraft(null);
      startTransition(() => router.refresh());
    } catch {
      setError("Spremanje nije uspjelo. Provjerite vezu i pokušajte ponovno.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/hours/${id}`, { method: "DELETE" });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(body?.error ?? "Brisanje nije uspjelo.");
        return;
      }
      setConfirmId(null);
      setConfirming(false);
      setDraft((current) => (current?.id === id ? null : current));
      startTransition(() => router.refresh());
    } catch {
      setError("Brisanje nije uspjelo. Provjerite vezu i pokušajte ponovno.");
    } finally {
      setBusy(false);
    }
  }

  const periodHours = logs.reduce((sum, log) => sum + log.hours, 0);

  return (
    <div className="hours-board" aria-busy={busy || pending}>
      {employees.length === 0 ? (
        <p className="empty-note">Nema aktivnih zaposlenika za zajedničku tablicu.</p>
      ) : (
        <div className="hours-scroll">
          <table className={`hours-grid ${view}`} onKeyDown={onGridKeyDown}>
            <caption className="sr-only">Evidencija radnih sati, {periodLabel}</caption>
            <thead>
              <tr>
                <th className="sticky-name" scope="col">Zaposlenik</th>
                {days.map((day) => (
                  <th key={day.date} scope="col" className={dayClass(day)} title={day.holiday ?? undefined}>
                    <span className="hours-dom">{day.day}</span>
                    <span className="hours-dow">
                      {day.weekday}
                      {day.holiday ? <span className="hours-spark" aria-hidden="true"> ✦</span> : null}
                    </span>
                    {day.holiday ? <span className={view === "month" ? "sr-only" : "hours-holiday-name"}>{day.holidayShort}</span> : null}
                  </th>
                ))}
                <th className="sticky-total" scope="col">Ukupno</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((employee, row) => {
                const rowLogs = logsByUser.get(employee.id);
                const rowMarks = markByUser.get(employee.id);
                const total = rowLogs ? [...rowLogs.values()].flat().reduce((sum, log) => sum + log.hours, 0) : 0;
                const meta = [employee.jobTitle, employee.locationName].filter(Boolean).join(" · ");
                const editable = canManage || employee.id === currentUserId;
                return (
                  <tr key={employee.id}>
                    <th className="sticky-name" scope="row">
                      <span className="hours-person">
                        {employee.fullName}
                        {employee.id === currentUserId ? <span className="hours-you">Vi</span> : null}
                      </span>
                      {meta ? <span className="hours-meta">{meta}</span> : null}
                    </th>
                    {days.map((day, col) => {
                      const dayLogs = rowLogs?.get(day.date) ?? [];
                      const badge = rowMarks?.get(day.date);
                      const open = editable || employee.id === currentUserId;
                      return (
                        <td key={day.date} className={dayClass(day)}>
                          {open ? (
                            <button
                              type="button"
                              className="hours-cell-btn"
                              data-row={row}
                              data-col={col}
                              aria-label={cellLabel(employee.fullName, day, dayLogs, badge)}
                              onClick={() => (dayLogs[0] ? openLog(dayLogs[0]) : openCreate(employee, day))}
                            >
                              <CellView logs={dayLogs} badge={badge} />
                            </button>
                          ) : (
                            <div className="hours-cell-static">
                              <CellView logs={dayLogs} badge={badge} />
                            </div>
                          )}
                        </td>
                      );
                    })}
                    <td className="sticky-total">{formatHours(Math.round(total * 100) / 100)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <section className="hours-list" aria-labelledby="hours-list-title">
        <div className="hours-list-head">
          <h2 id="hours-list-title">Upisani sati u ovom razdoblju</h2>
          <p>Ukupno u prikazu: <strong>{formatHours(Math.round(periodHours * 100) / 100)}</strong></p>
        </div>
        {error && !draft ? <p className="form-error" role="alert">{error}</p> : null}
        {listed.length === 0 ? (
          <p className="empty-note">U ovom razdoblju nema upisanih sati.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Datum</th>
                  <th>Zaposlenik</th>
                  <th>Lokacija</th>
                  <th>Vrsta</th>
                  <th>Vrijeme</th>
                  <th>Sati</th>
                  <th>Akcija</th>
                </tr>
              </thead>
              <tbody>
                {listed.map((log) => {
                  const editable = canEdit(log.userId, log.date);
                  return (
                    <tr key={log.id}>
                      <td>{formatLong(log.date)}</td>
                      <td>{log.employeeName}</td>
                      <td>{log.locationName}</td>
                      <td>{log.kind === "OVERTIME" ? "Prekovremeno" : "Dolazak"}</td>
                      <td>{log.open ? `${formatSpan(log.startTime, null)} traje` : formatSpan(log.startTime, log.endTime)}</td>
                      <td>{log.open ? "—" : formatHours(log.hours)}</td>
                      <td className="hours-actions">
                        {confirmId === log.id ? (
                          <div className="hours-confirm">
                            <span>Obrisati ovu evidenciju? Zapis se trajno uklanja.</span>
                            <button type="button" className="hours-text" onClick={() => setConfirmId(null)} disabled={busy}>Odustani</button>
                            <button type="button" className="hours-text hours-text-danger" onClick={() => remove(log.id)} disabled={busy}>{busy ? "Brišem…" : "Obriši"}</button>
                          </div>
                        ) : (
                          <div className="hours-confirm">
                            <button type="button" className="hours-text" onClick={() => openLog(log)}>{editable && !log.open ? "Uredi" : "Pogledaj"}</button>
                            {editable ? (
                              <button type="button" className="hours-text hours-text-danger" onClick={() => setConfirmId(log.id)} disabled={busy}>Obriši</button>
                            ) : null}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {draft ? (
        <div className="hours-overlay" onMouseDown={close}>
          <div ref={dialogRef} className="hours-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onMouseDown={(event) => event.stopPropagation()}>
            {confirming && draft.id ? (
              <div>
                <h2 id={titleId}>Brisanje evidencije</h2>
                <p className="hours-modal-copy">Obrisati evidenciju: {draft.employeeName}, {formatLong(draft.date)} Zapis se trajno uklanja.</p>
                {error ? <p className="form-error" role="alert">{error}</p> : null}
                <div className="hours-modal-actions">
                  <button ref={cancelRef} type="button" className="hours-secondary" onClick={() => setConfirming(false)} disabled={busy}>Odustani</button>
                  <button type="button" className="hours-danger" onClick={() => remove(draft.id ?? "")} disabled={busy}>{busy ? "Brišem…" : "Obriši evidenciju"}</button>
                </div>
              </div>
            ) : (
              <form onSubmit={onSubmit} noValidate>
                <h2 id={titleId}>{draft.id ? "Izmjena evidencije" : "Nova evidencija"}</h2>
                <p className="hours-modal-copy">{draft.employeeName}, {formatLong(draft.date)}</p>
                {draft.canEdit ? null : <p className="hours-lock">Otvoren dolazak zatvara se gumbom za odlazak. Prošle dane i tuđe zapise mijenja samo vlasnik ili voditelj.</p>}
                <fieldset disabled={busy || !draft.canEdit}>
                  <div className="hours-times">
                    <label>
                      Početak
                      <input type="time" step={60} value={draft.startTime} onChange={(event) => setDraft({ ...draft, startTime: event.target.value.slice(0, 5) })} />
                    </label>
                    <label>
                      Kraj
                      <input type="time" step={60} value={draft.endTime} onChange={(event) => setDraft({ ...draft, endTime: event.target.value.slice(0, 5) })} />
                    </label>
                    <label>
                      Vrsta
                      <select value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value === "OVERTIME" ? "OVERTIME" : "CLOCK" })}>
                        <option value="CLOCK">Dolazak</option>
                        <option value="OVERTIME">Prekovremeno</option>
                      </select>
                    </label>
                  </div>
                  <label>
                    Lokacija
                    <select value={draft.locationId} onChange={(event) => setDraft({ ...draft, locationId: event.target.value })}>
                      {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
                    </select>
                  </label>
                  <label>
                    Bilješka <span className="optional">neobavezno</span>
                    <textarea rows={3} maxLength={500} value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} />
                  </label>
                </fieldset>
                {error ? <p className="form-error" role="alert">{error}</p> : null}
                <div className="hours-modal-actions">
                  {draft.canEdit && draft.id ? (
                    <button type="button" className="hours-danger hours-danger-quiet" onClick={() => { setError(""); setConfirming(true); }} disabled={busy}>Obriši evidenciju</button>
                  ) : null}
                  <button type="button" className="hours-secondary" onClick={close} disabled={busy}>{draft.canEdit ? "Odustani" : "Zatvori"}</button>
                  {draft.canEdit ? (
                    <button type="submit" className="hours-primary" disabled={busy}>{busy ? "Spremam…" : draft.id ? "Spremi izmjene" : "Spremi evidenciju"}</button>
                  ) : null}
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function CellView({ logs, badge }: { logs: AttendanceLog[]; badge?: "GO" | "BO" | "SD" | "SL" | "NP" }) {
  const hours = logs.reduce((sum, log) => sum + log.hours, 0);
  const first = logs[0];
  if (!first && badge) {
    return (
      <span className="hours-cell-stack">
        <span className={`shift-badge shift-${badge}`}>{badge}</span>
      </span>
    );
  }
  if (!first) return <span className="hours-plus">+</span>;
  return (
    <span className="hours-cell-stack">
      {badge ? <span className={`shift-badge shift-${badge}`}>{badge}</span> : null}
      <span className="hours-span">{first.open ? `${formatSpan(first.startTime, null)}` : formatSpan(first.startTime, first.endTime)}</span>
      <span className="hours-amount">{first.open && logs.length === 1 ? "traje" : formatHours(Math.round(hours * 100) / 100)}</span>
    </span>
  );
}

function dayClass(day: AttendanceDay): string {
  const names = ["day"];
  if (day.weekend) names.push("is-weekend");
  if (day.holiday) names.push("is-holiday");
  if (day.today) names.push("is-today");
  return names.join(" ");
}

function cellLabel(name: string, day: AttendanceDay, logs: AttendanceLog[], badge?: string): string {
  if (logs.length === 0) return `${name}, ${formatLong(day.date)} ${badge ? badge : "Upiši sate."}`;
  return `${name}, ${formatLong(day.date)}, ${formatHours(logs.reduce((sum, log) => sum + log.hours, 0))}`;
}
