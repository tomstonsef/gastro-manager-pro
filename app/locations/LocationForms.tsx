"use client";

import { useState, type FormEvent } from "react";
import { saveLocationAction } from "@/app/locations/actions";

export function NewLocationForm() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = await saveLocationAction(new FormData(event.currentTarget));
    if (result?.error) {
      setError(result.error);
      setBusy(false);
    }
  }

  return (
    <form className="inline-form" onSubmit={onSubmit}>
      <input name="name" required minLength={2} maxLength={100} placeholder="Naziv lokacije" />
      <input name="address" maxLength={200} placeholder="Adresa, neobavezno" />
      <button className="primary" disabled={busy}>
        {busy ? "Spremam…" : "Dodaj lokaciju"}
      </button>
      {error ? <div className="form-error">{error}</div> : null}
    </form>
  );
}

export function EditLocationForm({
  location,
}: {
  location: { id: string; name: string; address: string | null; isActive: boolean };
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = await saveLocationAction(new FormData(event.currentTarget));
    if (result?.error) {
      setError(result.error);
      setBusy(false);
    }
  }

  return (
    <form className="inline-form" onSubmit={onSubmit}>
      <input type="hidden" name="id" value={location.id} />
      <input name="name" required minLength={2} maxLength={100} defaultValue={location.name} />
      <input name="address" maxLength={200} defaultValue={location.address ?? ""} placeholder="Adresa" />
      <label className="check">
        <input type="checkbox" name="isActive" defaultChecked={location.isActive} /> Aktivna
      </label>
      <button className="primary" disabled={busy}>
        {busy ? "Spremam…" : "Spremi"}
      </button>
      {error ? <div className="form-error">{error}</div> : null}
    </form>
  );
}
