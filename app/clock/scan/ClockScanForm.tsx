"use client";

import { useState, type FormEvent } from "react";

export function ClockScanForm({ token }: { token: string }) {
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const response = await fetch("/api/clock/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, pin }),
    });
    const data = await response.json().catch(() => ({}));
    setBusy(false);
    setPin("");
    if (!response.ok) {
      setError(data.error || "Prijava nije uspjela.");
      return;
    }
    setMessage(data.confirmation || "");
  }

  if (message) {
    return (
      <main className="kiosk-shell">
        <h1>{message}</h1>
      </main>
    );
  }

  return (
    <main className="kiosk-shell">
      <h1>Unesite svoj PIN</h1>
      <p>Vidjet ćete samo potvrdu prijave ili odjave.</p>
      <form className="employee-form" onSubmit={onSubmit}>
        <label>PIN
          <input value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="off" />
        </label>
        <button className="primary" type="submit" disabled={busy || pin.length < 4}>Potvrdi</button>
      </form>
      {error ? <p className="form-error">{error}</p> : null}
    </main>
  );
}
