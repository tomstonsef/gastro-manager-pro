"use client";

import { useMemo, useState } from "react";
import { cancelLeaveAction, createLeaveAction, decideLeaveAction, saveLeaveBalanceAction } from "@/app/leave/actions";
import { calendarDaysInclusive, countWorkingDays, LEAVE_FILE_ACCEPT, LEAVE_TYPE_LABELS, LEAVE_TYPES } from "@/lib/leave-rules";

export function LeaveRequestForm({
  locations,
  defaultLocationId,
}: {
  locations: { id: string; name: string }[];
  defaultLocationId: string;
}) {
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const counts = useMemo(() => {
    if (!startDate || !endDate || startDate > endDate) return null;
    return { working: countWorkingDays(startDate, endDate), calendar: calendarDaysInclusive(startDate, endDate) };
  }, [startDate, endDate]);

  return (
    <form className="employee-form" action={createLeaveAction}>
      <label>
        Vrsta
        <select name="type" defaultValue="GO" required>
          {LEAVE_TYPES.map((type) => <option key={type} value={type}>{LEAVE_TYPE_LABELS[type]}</option>)}
        </select>
      </label>
      <label>
        Lokacija
        <select name="locationId" defaultValue={defaultLocationId} required>
          {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
        </select>
      </label>
      <label>
        Od
        <input type="date" name="startDate" required value={startDate} onChange={(event) => setStartDate(event.target.value)} />
      </label>
      <label>
        Do
        <input type="date" name="endDate" required value={endDate} onChange={(event) => setEndDate(event.target.value)} />
      </label>
      {counts ? <p className="empty-note">Radni dani: {counts.working} · kalendarski dani: {counts.calendar}</p> : null}
      <label>
        Napomena <span className="optional">neobavezno</span>
        <textarea name="note" maxLength={500} />
      </label>
      <label>
        Prilog <span className="optional">doznaka ili potvrda, neobavezno</span>
        <input type="file" name="file" accept={LEAVE_FILE_ACCEPT} />
      </label>
      <button className="primary" type="submit">Predaj zahtjev</button>
    </form>
  );
}

export function LeaveDecisionForm({ id }: { id: string }) {
  return (
    <div className="leave-actions">
      <form action={decideLeaveAction}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="approve" value="1" />
        <input name="decisionNote" placeholder="Napomena voditelja" maxLength={500} />
        <button className="primary" type="submit">Odobri</button>
      </form>
      <form action={decideLeaveAction}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="approve" value="0" />
        <input name="decisionNote" placeholder="Razlog odbijanja" maxLength={500} />
        <button className="primary" type="submit">Odbij</button>
      </form>
    </div>
  );
}

export function LeaveCancelForm({ id }: { id: string }) {
  return (
    <form action={cancelLeaveAction}>
      <input type="hidden" name="id" value={id} />
      <button className="text-button" type="submit">Otkaži</button>
    </form>
  );
}

export function LeaveBalanceForm({
  userId,
  year,
  entitlementDays,
  carryoverDays,
}: {
  userId: string;
  year: number;
  entitlementDays: number;
  carryoverDays: number;
}) {
  return (
    <form className="inline-form" action={saveLeaveBalanceAction}>
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="year" value={year} />
      <label>Pravo <input name="entitlementDays" type="number" min={0} max={60} defaultValue={entitlementDays} /></label>
      <label>Prijenos <input name="carryoverDays" type="number" min={0} max={60} defaultValue={carryoverDays} /></label>
      <button className="primary" type="submit">Spremi</button>
    </form>
  );
}
