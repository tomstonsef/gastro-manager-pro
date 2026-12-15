"use client";

import { useState, type FormEvent } from "react";

export function LoginForm({
  employees,
}: {
  employees: { id: string; fullName: string; roleLabel: string }[];
}) {
  const [userId, setUserId] = useState(employees[0]?.id ?? "");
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
        body: JSON.stringify({ userId, pin }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Prijava nije uspjela.");
      window.location.href = "/";
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Dogodila se pogreška.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <label>
        Zaposlenik
        <select className="login-select" value={userId} onChange={(event) => setUserId(event.target.value)} required>
          {employees.map((employee) => (
            <option key={employee.id} value={employee.id}>
              {employee.fullName} · {employee.roleLabel}
            </option>
          ))}
        </select>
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
      <button className="primary setup-submit" disabled={busy || !userId}>
        {busy ? "Prijava…" : "Prijavi se"}
      </button>
    </form>
  );
}
