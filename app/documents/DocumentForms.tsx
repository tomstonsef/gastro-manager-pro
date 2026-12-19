"use client";

import { useState, type FormEvent } from "react";
import { defaultRestrictedToOwnerManager } from "@/lib/document-access";
import { DOCUMENT_ACCEPT, DOCUMENT_LABELS, RESTRICTED_DOCUMENT_LABEL } from "@/lib/ops-rules";

export function UploadForm({
  locations,
  people,
  suppliers,
  enabled,
  canRestrict,
}: {
  locations: { id: string; name: string }[];
  people: { id: string; fullName: string }[];
  suppliers: { id: string; name: string }[];
  enabled: boolean;
  canRestrict: boolean;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState("OSTALO");
  const [userId, setUserId] = useState("");
  const [restricted, setRestricted] = useState(true);
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const response = await fetch("/api/documents", { method: "POST", body: new FormData(event.currentTarget) });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      setError(result.error || "Spremanje nije uspjelo.");
      setBusy(false);
      return;
    }
    window.location.href = "/documents";
  }
  return (
    <form className="employee-form" onSubmit={onSubmit}>
      <h2>Novi dokument</h2>
      <label>Naziv<input name="title" required minLength={2} maxLength={140} /></label>
      <label>Kategorija
        <select
          name="category"
          value={category}
          onChange={(event) => {
            const next = event.target.value;
            setCategory(next);
            setRestricted(defaultRestrictedToOwnerManager({ category: next, userId }));
          }}
        >
          {Object.entries(DOCUMENT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {canRestrict ? (
        <label className="check">
          <input type="hidden" name="restrictedToOwnerManager" value="0" />
          <input
            type="checkbox"
            name="restrictedToOwnerManager"
            value="1"
            checked={restricted}
            onChange={(event) => setRestricted(event.target.checked)}
          />
          {RESTRICTED_DOCUMENT_LABEL}
        </label>
      ) : null}
      <label>Broj dokumenta <span className="optional">neobavezno</span><input name="documentNumber" maxLength={80} /></label>
      <label>Datum izdavanja <span className="optional">neobavezno</span><input type="date" name="issueDate" /></label>
      <label>Rok valjanosti <span className="optional">neobavezno</span><input type="date" name="expiresOn" /></label>
      <label>Lokacija
        <select name="locationId" defaultValue=""><option value="">Nije vezano uz lokaciju</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
      </label>
      <label>Zaposlenik
        <select
          name="userId"
          value={userId}
          onChange={(event) => {
            const next = event.target.value;
            setUserId(next);
            setRestricted(defaultRestrictedToOwnerManager({ category, userId: next }));
          }}
        >
          <option value="">Nije vezano uz zaposlenika</option>
          {people.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}
        </select>
      </label>
      <label>Dobavljač
        <select name="supplierId" defaultValue=""><option value="">Nije vezano uz dobavljača</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select>
      </label>
      <label>Bilješka<textarea name="notes" maxLength={500} /></label>
      <label>Datoteka <span className="optional">PDF, XLSX ili fotografija, nije obavezna</span><input name="file" type="file" accept={DOCUMENT_ACCEPT} disabled={!enabled} /></label>
      {enabled ? null : <p className="empty-note">Datoteka se ne može prenijeti dok arhiva nije povezana. Rok i podaci se i dalje mogu spremiti.</p>}
      <button className="primary setup-submit" disabled={busy}>{busy ? "Šaljem…" : "Spremi dokument"}</button>
      {error ? <div className="form-error">{error}</div> : null}
    </form>
  );
}
