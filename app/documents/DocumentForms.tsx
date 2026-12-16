"use client";

import { useState, type FormEvent } from "react";
import { DOCUMENT_LABELS } from "@/lib/ops-rules";

export function UploadForm({
  locations,
  people,
  enabled,
}: {
  locations: { id: string; name: string }[];
  people: { id: string; fullName: string }[];
  enabled: boolean;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!enabled) return null;
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const response = await fetch("/api/documents", { method: "POST", body: new FormData(event.currentTarget) });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      setError(result.error || "Prijenos nije uspio.");
      setBusy(false);
      return;
    }
    window.location.href = "/documents";
  }
  return (
    <form className="employee-form" onSubmit={onSubmit}>
      <label>Naziv<input name="title" required minLength={2} maxLength={140} /></label>
      <label>Kategorija
        <select name="category" defaultValue="OTHER">{Object.entries(DOCUMENT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      </label>
      <label>Lokacija
        <select name="locationId" defaultValue=""><option value="">Nije vezano uz lokaciju</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
      </label>
      <label>Zaposlenik
        <select name="userId" defaultValue=""><option value="">Nije vezano uz zaposlenika</option>{people.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}</select>
      </label>
      <label>Rok valjanosti <span className="optional">neobavezno</span><input type="date" name="expiresOn" /></label>
      <label>Datoteka<input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required /></label>
      <button className="primary setup-submit" disabled={busy}>{busy ? "Šaljem…" : "Prenesi dokument"}</button>
      {error ? <div className="form-error">{error}</div> : null}
    </form>
  );
}
