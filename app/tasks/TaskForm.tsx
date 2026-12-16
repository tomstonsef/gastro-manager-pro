"use client";

import { useState, type FormEvent } from "react";
import { createTaskAction } from "@/app/tasks/actions";

export function TaskForm({ locations, people }: { locations: { id: string; name: string }[]; people: { id: string; fullName: string }[]; action?: unknown }) {
  const [error, setError] = useState("");
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await createTaskAction(new FormData(event.currentTarget));
    if (result?.error) setError(result.error);
  }
  return (
    <form className="inline-form" onSubmit={onSubmit}>
      <input name="title" required minLength={2} maxLength={140} placeholder="Naslov zadatka" />
      <input name="details" maxLength={1000} placeholder="Opis" />
      <select name="locationId" defaultValue=""><option value="">Bez lokacije</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
      <select name="assigneeId" defaultValue=""><option value="">Bez izvršitelja</option>{people.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}</select>
      <input type="date" name="dueOn" />
      <button className="primary" type="submit">Dodaj zadatak</button>
      {error ? <div className="form-error">{error}</div> : null}
    </form>
  );
}
