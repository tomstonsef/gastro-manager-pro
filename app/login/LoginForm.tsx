"use client";

import { useState, type FormEvent } from "react";
import { LOGIN_FAILED_MESSAGE } from "@/lib/login-id";

export function LoginForm({ companyId }: { companyId: string }) {
  const [identifier, setIdentifier] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, companyId, pin }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || LOGIN_FAILED_MESSAGE);
      window.location.href = "/";
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Dogodila se pogreška.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <label>
        E-mail ili ime i prezime
        <input
          required
          autoComplete="username"
          maxLength={120}
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
          placeholder="ana@primjer.hr ili Ana Horvat"
        />
      </label>
      <label>
        Osobni PIN
        <input
          required
          inputMode="numeric"
          autoComplete="off"
          pattern="[0-9]{4,6}"
          minLength={4}
          maxLength={6}
          value={pin}
          onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="4 do 6 znamenki"
        />
      </label>
      {error ? <div className="form-error">{error}</div> : null}
      <button className="primary setup-submit" disabled={busy || !identifier.trim()}>
        {busy ? "Prijava…" : "Prijavi se"}
      </button>
    </form>
  );
}
