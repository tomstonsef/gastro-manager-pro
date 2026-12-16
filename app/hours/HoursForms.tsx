"use client";

import { useState, type FormEvent } from "react";
import { addTimeAction, clockAction } from "@/app/hours/actions";

export function ClockForm({ locations, open }: { locations: { id: string; name: string }[]; open: boolean }) {
  const [error, setError] = useState("");
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await clockAction(new FormData(event.currentTarget));
    if (result?.error) setError(result.error);
  }
  return (
    <form className="inline-form" onSubmit={onSubmit}>
      {open ? <input type="hidden" name="mode" value="out" /> : (
        <select name="locationId" required defaultValue={locations[0]?.id ?? ""}>
          {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
        </select>
      )}
      <button className="primary" type="submit">{open ? "Evidentiraj odlazak" : "Evidentiraj dolazak"}</button>
      {error ? <div className="form-error">{error}</div> : null}
    </form>
  );
}

export function ManualTimeForm({ locations, people }: { locations: { id: string; name: string }[]; people: { id: string; fullName: string }[] }) {
  const [error, setError] = useState("");
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await addTimeAction(new FormData(event.currentTarget));
    if (result?.error) setError(result.error);
  }
  return (
    <form className="inline-form" onSubmit={onSubmit}>
      <input type="date" name="date" required />
      <input type="time" name="start" required />
      <input type="time" name="end" required />
      <select name="kind" defaultValue="CLOCK"><option value="CLOCK">Dolazak</option><option value="OVERTIME">Prekovremeno</option></select>
      <select name="locationId" required defaultValue={locations[0]?.id ?? ""}>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
      <select name="userId" required defaultValue={people[0]?.id ?? ""}>{people.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}</select>
      <button className="primary" type="submit">Dodaj evidenciju</button>
      {error ? <div className="form-error">{error}</div> : null}
    </form>
  );
}
