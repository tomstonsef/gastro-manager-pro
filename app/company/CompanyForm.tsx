"use client";

import { useState, type FormEvent } from "react";
import { saveCompanyAction } from "@/app/company/actions";

export function CompanyForm({ name }: { name: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = await saveCompanyAction(new FormData(event.currentTarget));
    if (result?.error) {
      setError(result.error);
      setBusy(false);
    }
  }

  return (
    <form className="employee-form" onSubmit={onSubmit}>
      <label>
        Naziv tvrtke
        <input name="name" required minLength={2} maxLength={100} defaultValue={name} />
      </label>
      {error ? <div className="form-error">{error}</div> : null}
      <button className="primary setup-submit" disabled={busy}>
        {busy ? "Spremam…" : "Spremi naziv"}
      </button>
    </form>
  );
}
