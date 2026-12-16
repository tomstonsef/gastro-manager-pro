"use client";

import { useState, type FormEvent } from "react";
import { createNoticeAction } from "@/app/notices/actions";

export function NoticeForm({ locations }: { locations: { id: string; name: string }[]; action?: unknown }) {
  const [error, setError] = useState("");
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await createNoticeAction(new FormData(event.currentTarget));
    if (result?.error) setError(result.error);
  }
  return (
    <form className="employee-form" onSubmit={onSubmit}>
      <label>Naslov<input name="title" required minLength={2} maxLength={140} /></label>
      <label>Tekst<textarea name="body" required minLength={2} maxLength={4000} rows={4} /></label>
      <label>Lokacija
        <select name="locationId" defaultValue=""><option value="">Cijela tvrtka</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
      </label>
      <button className="primary setup-submit" type="submit">Objavi</button>
      {error ? <div className="form-error">{error}</div> : null}
    </form>
  );
}
