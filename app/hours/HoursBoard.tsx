"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import {
  canEditEntry,
  canOpenCell,
  describeDay,
  formatHours,
  formatLong,
  formatSpan,
  parseWorkLogFields,
  roundHours,
  SHIFT_LABELS,
  SHIFT_SHORT,
  STATUS_LABELS,
  type AttendanceDay,
  type HoursEmployeeDto,
  type HoursLogDto,
  type HoursView,
  type ShiftCode,
  type WorkLogStatus,
} from "@/lib/hours-calendar";

type Draft = {
  id: string | null;
  userId: string;
  employeeName: string;
  date: string;
  startTime: string;
  endTime: string;
  breakMinutes: string;
  note: string;
  shiftCode: ShiftCode | "";
  status: WorkLogStatus;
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
  currentUserId,
  canManage,
  today,
  periodLabel,
}: {
  view: HoursView;
  days: AttendanceDay[];
  employees: HoursEmployeeDto[];
  logs: HoursLogDto[];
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
  const actor = { id: currentUserId, canManage };
  const draftKey = draft ? `${draft.userId}:${draft.date}:${draft.id ?? "new"}` : null;

  const logsByUser = useMemo(() => {
    const map = new Map<string, Map<string, HoursLogDto>>();
    for (const log of logs) {
      const row = map.get(log.userId) ?? new Map<string, HoursLogDto>();
      row.set(log.date, log);
      map.set(log.userId, row);
    }
    return map;
  }, [logs]);

  const listed = useMemo(
    () =>
      [...logs].sort((a, b) => {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return a.employeeName.localeCompare(b.employeeName, "hr");
      }),
    [logs],
  );

  const periodTotal = useMemo(() => roundHours(logs.reduce((sum, log) => sum + log.hours, 0)), [logs]);
  const preview = draft
    ? parseWorkLogFields({
        startTime: draft.startTime,
        endTime: draft.endTime,
        breakMinutes: draft.breakMinutes.trim() === "" ? 0 : Number(draft.breakMinutes),
        note: draft.note,
        shiftCode: draft.shiftCode,
        status: draft.status,
      })
    : null;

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

  function openCell(employee: HoursEmployeeDto, day: AttendanceDay, log: HoursLogDto | undefined) {
    if (!canOpenCell(actor, employee.id)) return;
    setConfirmId(null);
    setConfirming(false);
    setError("");
    setDraft({
      id: log?.id ?? null,
      userId: employee.id,
      employeeName: employee.fullName,
      date: day.date,
      startTime: log?.startTime ?? "",
      endTime: log?.endTime ?? "",
      breakMinutes: log ? String(log.breakMinutes) : "0",
      note: log?.note ?? "",
      shiftCode: log?.shiftCode ?? "",
      status: log?.status ?? "DRAFT",
      canEdit: canEditEntry(actor, employee.id, log?.status ?? null),
    });
  }

  function openLog(log: HoursLogDto) {
    const employee = employees.find((item) => item.id === log.userId) ?? {
      id: log.userId,
      fullName: log.employeeName,
      jobTitle: null,
      locationName: null,
      role: "EMPLOYEE" as const,
    };
    openCell(employee, days.find((item) => item.date === log.date) ?? describeDay(log.date, today), log);
  }

  function onGridKeyDown(event: KeyboardEvent<HTMLTableElement>) {
    const delta = ARROWS[event.key];
    if (!delta || !(event.target instanceof HTMLButtonElement)) return;
    const row = Number(event.target.dataset.row);
    const col = Number(event.target.dataset.col);
    if (!Number.isInteger(row) || !Number.isInteger(col)) return;
    const next = event.currentTarget.querySelector<HTMLButtonElement>(
      `button[data-row="${row + delta[0]}"][data-col="${col + delta[1]}"]`,
    );
    if (!next) return;
    event.preventDefault();
    next.focus();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft?.canEdit || !preview) return;
    if (!preview.ok) {
      setError(preview.error);
      return;
    }
    const payload = {
      startTime: preview.value.startTime,
      endTime: preview.value.endTime,
      breakMinutes: preview.value.breakMinutes,
      note: preview.value.note,
      shiftCode: preview.value.shiftCode,
      ...(canManage ? { status: preview.value.status ?? draft.status } : {}),
    };
    setBusy(true);
    setError("");
    try {
      const response = await fetch(draft.id ? `/api/hours/${draft.id}` : "/api/hours", {
        method: draft.id ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft.id ? payload : { ...payload, userId: draft.userId, date: draft.date }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(body?.error ?? "Spremanje nije uspjelo.");
        return;
      }
      setDraft(null);
      setConfirming(false);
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
                <th className="sticky-name" scope="col">
                  Zaposlenik
                </th>
                {days.map((day) => (
                  <th key={day.date} scope="col" className={dayClass(day)} title={day.holiday ?? undefined}>
                    <span className="hours-dom">{day.day}</span>
                    <span className="hours-dow">
                      {day.weekday}
                      {day.holiday ? (
                        <span className="hours-spark" aria-hidden="true">
                          {" "}
                          ✦
                        </span>
                      ) : null}
                    </span>
                    {day.holiday ? <span className={view === "month" ? "sr-only" : "hours-holiday-name"}>{day.holidayShort}</span> : null}
                  </th>
                ))}
                <th className="sticky-total" scope="col">
                  Ukupno
                </th>
              </tr>
            </thead>
            <tbody>
              {employees.map((employee, row) => {
                const rowLogs = logsByUser.get(employee.id);
                const total = roundHours([...(rowLogs?.values() ?? [])].reduce((sum, log) => sum + log.hours, 0));
                const meta = [employee.jobTitle, employee.locationName].filter(Boolean).join(" · ");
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
                      const log = rowLogs?.get(day.date);
                      const open = canOpenCell(actor, employee.id);
                      const label = cellLabel(employee.fullName, day, log);
                      return (
                        <td key={day.date} className={dayClass(day)}>
                          {open ? (
                            <button
                              type="button"
                              className="hours-cell-btn"
                              data-row={row}
                              data-col={col}
                              aria-label={label}
                              onClick={() => openCell(employee, day, log)}
                            >
                              <CellView log={log} interactive />
                            </button>
                          ) : (
                            <div className="hours-cell-static">
                              <CellView log={log} interactive={false} />
                              {log ? null : <span className="sr-only">nema upisa</span>}
                            </div>
                          )}
                        </td>
                      );
                    })}
                    <td className="sticky-total">{formatHours(total)}</td>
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
          <p>
            Ukupno u prikazu: <strong>{formatHours(periodTotal)}</strong>
          </p>
        </div>
        {error && !draft ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        {listed.length === 0 ? (
          <p className="empty-note">U ovom razdoblju nema upisanih sati.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Datum</th>
                  <th>Zaposlenik</th>
                  <th>Vrijeme</th>
                  <th>Pauza</th>
                  <th>Sati</th>
                  <th>Oznaka</th>
                  <th>Status</th>
                  <th>Akcija</th>
                </tr>
              </thead>
              <tbody>
                {listed.map((log) => {
                  const editable = canEditEntry(actor, log.userId, log.status);
                  const own = log.userId === currentUserId;
                  return (
                    <tr key={log.id}>
                      <td>{formatLong(log.date)}</td>
                      <td>{log.employeeName}</td>
                      <td>{formatSpan(log.startTime, log.endTime) || "—"}</td>
                      <td>{log.breakMinutes} min</td>
                      <td>{formatHours(log.hours)}</td>
                      <td>{log.shiftCode ? SHIFT_LABELS[log.shiftCode] : "—"}</td>
                      <td>{STATUS_LABELS[log.status]}</td>
                      <td className="hours-actions">
                        {confirmId === log.id ? (
                          <div className="hours-confirm">
                            <span>Obrisati ovu evidenciju? Zapis se trajno uklanja.</span>
                            <button type="button" className="hours-text" onClick={() => setConfirmId(null)} disabled={busy}>
                              Odustani
                            </button>
                            <button type="button" className="hours-text hours-text-danger" onClick={() => remove(log.id)} disabled={busy}>
                              {busy ? "Brišem…" : "Obriši"}
                            </button>
                          </div>
                        ) : (
                          <div className="hours-confirm">
                            {editable || own ? (
                              <button type="button" className="hours-text" onClick={() => openLog(log)}>
                                {editable ? "Uredi" : "Pogledaj"}
                              </button>
                            ) : null}
                            {editable ? (
                              <button type="button" className="hours-text hours-text-danger" onClick={() => setConfirmId(log.id)} disabled={busy}>
                                Obriši
                              </button>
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
          <div
            ref={dialogRef}
            className="hours-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onMouseDown={(event) => event.stopPropagation()}
          >
            {confirming && draft.id ? (
              <div>
                <h2 id={titleId}>Brisanje evidencije</h2>
                <p className="hours-modal-copy">
                  Obrisati evidenciju za {draft.employeeName}, {formatLong(draft.date)} Zapis se trajno uklanja.
                </p>
                {error ? (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                ) : null}
                <div className="hours-modal-actions">
                  <button ref={cancelRef} type="button" className="hours-secondary" onClick={() => setConfirming(false)} disabled={busy}>
                    Odustani
                  </button>
                  <button type="button" className="hours-danger" onClick={() => remove(draft.id ?? "")} disabled={busy}>
                    {busy ? "Brišem…" : "Obriši evidenciju"}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={onSubmit} noValidate>
                <h2 id={titleId}>{draft.id ? "Izmjena evidencije" : "Nova evidencija"}</h2>
                <p className="hours-modal-copy">
                  {draft.employeeName}, {formatLong(draft.date)}
                </p>
                {draft.canEdit ? null : <p className="hours-lock">Odobrenu evidenciju može mijenjati vlasnik ili voditelj.</p>}
                <fieldset disabled={busy || !draft.canEdit}>
                  <div className="hours-times">
                    <label>
                      Početak
                      <input
                        type="time"
                        step={60}
                        value={draft.startTime}
                        onChange={(event) => setDraft({ ...draft, startTime: event.target.value.slice(0, 5) })}
                      />
                    </label>
                    <label>
                      Kraj
                      <input
                        type="time"
                        step={60}
                        value={draft.endTime}
                        onChange={(event) => setDraft({ ...draft, endTime: event.target.value.slice(0, 5) })}
                      />
                    </label>
                    <label>
                      Pauza (minute)
                      <input
                        inputMode="numeric"
                        min={0}
                        max={720}
                        value={draft.breakMinutes}
                        onChange={(event) => setDraft({ ...draft, breakMinutes: event.target.value })}
                      />
                    </label>
                  </div>
                  <label>
                    Oznaka
                    <select
                      value={draft.shiftCode}
                      onChange={(event) => setDraft({ ...draft, shiftCode: event.target.value as ShiftCode | "" })}
                    >
                      <option value="">Bez oznake</option>
                      <option value="R">R — redovni rad</option>
                      <option value="GO">GO — godišnji</option>
                      <option value="BO">BO — bolovanje</option>
                      <option value="SD">SD — slobodan dan</option>
                      <option value="BL">BL — blagdan</option>
                    </select>
                  </label>
                  {draft.shiftCode && draft.shiftCode !== "R" ? (
                    <p className="hours-hint">Za godišnji, bolovanje, slobodan dan i blagdan početak i kraj nisu obavezni.</p>
                  ) : null}
                  {canManage ? (
                    <label>
                      Status
                      <select
                        value={draft.status}
                        onChange={(event) => setDraft({ ...draft, status: event.target.value as WorkLogStatus })}
                      >
                        <option value="DRAFT">Skica</option>
                        <option value="SUBMITTED">Predano</option>
                        <option value="APPROVED">Odobreno</option>
                      </select>
                    </label>
                  ) : (
                    <p className="hours-status-line">Status: {STATUS_LABELS[draft.status]}</p>
                  )}
                  <label>
                    Bilješka <span className="optional">neobavezno</span>
                    <textarea
                      rows={3}
                      maxLength={500}
                      value={draft.note}
                      placeholder="Smjena, napomena, zamjena…"
                      onChange={(event) => setDraft({ ...draft, note: event.target.value })}
                    />
                  </label>
                </fieldset>
                {preview?.ok ? <p className="hours-preview">Obračun: {formatHours(preview.value.hours)}</p> : null}
                {error ? (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                ) : null}
                <div className="hours-modal-actions">
                  {draft.canEdit && draft.id ? (
                    <button type="button" className="hours-danger hours-danger-quiet" onClick={() => { setError(""); setConfirming(true); }} disabled={busy}>
                      Obriši evidenciju
                    </button>
                  ) : null}
                  <button type="button" className="hours-secondary" onClick={close} disabled={busy}>
                    {draft.canEdit ? "Odustani" : "Zatvori"}
                  </button>
                  {draft.canEdit ? (
                    <button type="submit" className="hours-primary" disabled={busy}>
                      {busy ? "Spremam…" : draft.id ? "Spremi izmjene" : "Spremi evidenciju"}
                    </button>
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

function CellView({ log, interactive }: { log: HoursLogDto | undefined; interactive: boolean }) {
  if (!log) {
    return interactive ? <span className="hours-plus">+</span> : <span className="hours-dot">·</span>;
  }
  const span = formatSpan(log.startTime, log.endTime);
  const code = log.shiftCode;
  if (code && code !== "R" && !span) {
    return (
      <span className="hours-cell-stack">
        <span className={`shift-badge shift-${code}`}>{code}</span>
        <span className="hours-code-label">{SHIFT_SHORT[code]}</span>
      </span>
    );
  }
  return (
    <span className="hours-cell-stack">
      {code && code !== "R" ? <span className={`shift-badge shift-${code}`}>{code}</span> : null}
      {span ? <span className="hours-span">{span}</span> : null}
      <span className="hours-amount">{formatHours(log.hours)}</span>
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

function cellLabel(name: string, day: AttendanceDay, log: HoursLogDto | undefined): string {
  const when = formatLong(day.date);
  if (!log) return `${name}, ${when} Upiši sate.`;
  const parts = [name, when];
  if (log.shiftCode) parts.push(SHIFT_LABELS[log.shiftCode]);
  const span = formatSpan(log.startTime, log.endTime);
  if (span) parts.push(span);
  if (span || !log.shiftCode || log.shiftCode === "R") parts.push(formatHours(log.hours));
  if (log.status === "APPROVED") parts.push("odobreno");
  return parts.join(", ");
}
