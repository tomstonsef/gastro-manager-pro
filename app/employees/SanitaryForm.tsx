"use client";

import { useState, type FormEvent } from "react";

export function SanitaryForm({ userId, locationId, expiresOn }: { userId: string; locationId: string; expiresOn: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const response = await fetch("/api/documents", { method: "POST", body: new FormData(event.currentTarget) });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      setError(result.error || "Sanitarna iskaznica nije spremljena.");
      setBusy(false);
      return;
    }
    window.location.href = `/employees/${userId}`;
  }
  return (
    <form className="employee-form" onSubmit={onSubmit}>
      <h2>Sanitarna iskaznica</h2>
      <input type="hidden" name="sanitary" value="1" />
      <input type="hidden" name="category" value="SANITARNA" />
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="locationId" value={locationId} />
      <label>Vrijedi do<input type="date" name="expiresOn" required defaultValue={expiresOn} /></label>
      <label>Preslika <span className="optional">PDF ili fotografija, nije obavezna</span><input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" /></label>
      <button className="primary setup-submit" type="submit" disabled={busy}>{busy ? "Spremam…" : "Spremi iskaznicu"}</button>
      {error ? <div className="form-error">{error}</div> : null}
    </form>
  );
}
