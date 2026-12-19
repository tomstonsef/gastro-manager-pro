"use client";

import { useState, type FormEvent } from "react";
import { defaultRestrictedToOwnerManager } from "@/lib/document-access";
import { DOCUMENT_ACCEPT, DOCUMENT_LABELS, RESTRICTED_DOCUMENT_LABEL } from "@/lib/ops-rules";

export function EmployeeDocumentForm({
  userId,
  locationId,
  enabled,
  canRestrict,
}: {
  userId: string;
  locationId: string;
  enabled: boolean;
  canRestrict: boolean;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState("OSTALO");
  const [restricted, setRestricted] = useState(() => defaultRestrictedToOwnerManager({ category: "OSTALO", userId }));
  const returnTo = `/employees/${userId}`;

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
    window.location.href = returnTo;
  }

  return (
    <form className="employee-form employee-doc-upload" onSubmit={onSubmit}>
      <h2>Brzo učitavanje dokumenta za ovog radnika</h2>
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="locationId" value={locationId} />
      <input type="hidden" name="returnTo" value={returnTo} />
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
      <label>Rok valjanosti <span className="optional">neobavezno</span><input type="date" name="expiresOn" /></label>
      <label>Bilješka <span className="optional">neobavezno</span><textarea name="notes" maxLength={500} /></label>
      <label>Datoteka <span className="optional">PDF, JPG, PNG ili XLSX, nije obavezna</span><input name="file" type="file" accept={DOCUMENT_ACCEPT} disabled={!enabled} /></label>
      {enabled ? null : <p className="empty-note">Datoteka se ne može prenijeti dok arhiva nije povezana. Rok i podaci se i dalje mogu spremiti.</p>}
      <button className="primary setup-submit" disabled={busy}>{busy ? "Šaljem…" : "Spremi dokument"}</button>
      {error ? <div className="form-error">{error}</div> : null}
    </form>
  );
}
