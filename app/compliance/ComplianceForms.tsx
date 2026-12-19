"use client";

import { useState, type FormEvent } from "react";
import { CERTIFICATE_ACCEPT, COMPLIANCE_CATEGORIES, COMPLIANCE_CATEGORY_LABELS } from "@/lib/compliance-rules";

export function ComplianceCreateForm({
  locations,
  defaultLocationId,
}: {
  locations: { id: string; name: string }[];
  defaultLocationId: string;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const response = await fetch("/api/compliance", { method: "POST", body: new FormData(event.currentTarget) });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      setError(result.error || "Atest nije spremljen.");
      setBusy(false);
      return;
    }
    window.location.href = "/compliance?saved=1";
  }
  return (
    <form className="employee-form" onSubmit={onSubmit}>
      <h2>Novi atest ili rok</h2>
      <label>Lokacija
        <select name="locationId" defaultValue={defaultLocationId}>
          {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
        </select>
      </label>
      <label>Naziv<input name="title" required minLength={2} /></label>
      <label>Kategorija
        <select name="category" defaultValue="FIRE_SAFETY">
          {COMPLIANCE_CATEGORIES.map((value) => <option key={value} value={value}>{COMPLIANCE_CATEGORY_LABELS[value]}</option>)}
        </select>
      </label>
      <label>Izvođač / serviser<input name="providerName" /></label>
      <label>Telefon<input name="providerPhone" /></label>
      <label>E-mail<input name="providerEmail" type="email" /></label>
      <label>Datum pregleda<input name="lastInspectionDate" type="date" required /></label>
      <label>Valjanost (mjeseci)<input name="validityMonths" type="number" min={1} max={120} defaultValue={12} required /></label>
      <label className="check"><input type="checkbox" name="remindAt30" value="1" defaultChecked /> Podsjetnik 30 dana</label>
      <label className="check"><input type="checkbox" name="remindAt14" value="1" defaultChecked /> Podsjetnik 14 dana</label>
      <label className="check"><input type="checkbox" name="remindAt7" value="1" defaultChecked /> Podsjetnik 7 dana</label>
      <label>Bilješka<textarea name="notes" /></label>
      <label>Certifikat <span className="optional">PDF ili fotografija, nije obavezna</span>
        <input name="file" type="file" accept={CERTIFICATE_ACCEPT} />
      </label>
      <button className="primary" type="submit" disabled={busy}>{busy ? "Spremam…" : "Spremi atest"}</button>
      {error ? <div className="form-error">{error}</div> : null}
    </form>
  );
}

export function ComplianceRenewForm({ id, validityMonths }: { id: string; validityMonths: number }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const response = await fetch(`/api/compliance/${id}/renew`, { method: "POST", body: new FormData(event.currentTarget) });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      setError(result.error || "Obnova nije spremljena.");
      setBusy(false);
      return;
    }
    window.location.href = "/compliance?saved=1";
  }
  return (
    <form className="inline-form" onSubmit={onSubmit}>
      <input name="lastInspectionDate" type="date" required />
      <input name="validityMonths" type="number" min={1} max={120} defaultValue={validityMonths} required />
      <input name="file" type="file" accept={CERTIFICATE_ACCEPT} />
      <button className="primary" type="submit" disabled={busy}>{busy ? "Spremam…" : "Obnovi atest"}</button>
      {error ? <div className="form-error">{error}</div> : null}
    </form>
  );
}

export function ComplianceDeleteButton({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  async function onClick() {
    if (!window.confirm("Obrisati ovaj atest?")) return;
    setBusy(true);
    const response = await fetch(`/api/compliance/${id}`, { method: "DELETE" });
    if (!response.ok) {
      setBusy(false);
      return;
    }
    window.location.href = "/compliance";
  }
  return <button className="text-button" type="button" onClick={onClick} disabled={busy}>Obriši</button>;
}
