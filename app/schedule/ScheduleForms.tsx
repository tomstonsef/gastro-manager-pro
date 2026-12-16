"use client";

import { useState, type FormEvent } from "react";
import { createShiftAction, requestSwapAction } from "@/app/schedule/actions";
import { SHIFT_LABELS } from "@/lib/ops-rules";

export function NewShiftForm({
  locations,
  people,
  date,
}: {
  locations: { id: string; name: string }[];
  people: { id: string; fullName: string }[];
  date: string;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = await createShiftAction(new FormData(event.currentTarget));
    if (result?.error) {
      setError(result.error);
      setBusy(false);
    }
  }
  return (
    <form className="inline-form" onSubmit={onSubmit}>
      <input type="date" name="date" required defaultValue={date} />
      <input type="time" name="start" required defaultValue="09:00" />
      <input type="time" name="end" required defaultValue="17:00" />
      <select name="locationId" required defaultValue={locations[0]?.id ?? ""}>
        {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
      </select>
      <select name="userId" required defaultValue={people[0]?.id ?? ""}>
        {people.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}
      </select>
      <select name="kind" defaultValue="WORK">
        {Object.entries(SHIFT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <input name="notes" maxLength={200} placeholder="Bilješka" />
      <button className="primary" disabled={busy || locations.length === 0 || people.length === 0}>{busy ? "Spremam…" : "Dodaj smjenu"}</button>
      {error ? <div className="form-error">{error}</div> : null}
    </form>
  );
}

export function SwapForm({ shiftId, people }: { shiftId: string; people: { id: string; fullName: string }[] }) {
  const [error, setError] = useState("");
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await requestSwapAction(new FormData(event.currentTarget));
    if (result?.error) setError(result.error);
  }
  return (
    <form className="inline-form" onSubmit={onSubmit}>
      <input type="hidden" name="shiftId" value={shiftId} />
      <select name="targetUserId" required defaultValue="">
        <option value="">Zamjena</option>
        {people.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}
      </select>
      <button className="text-button" type="submit">Zatraži</button>
      {error ? <div className="form-error">{error}</div> : null}
    </form>
  );
}
