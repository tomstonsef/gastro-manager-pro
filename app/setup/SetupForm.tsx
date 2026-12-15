"use client";

import { useState, type FormEvent } from "react";

const empty = { companyName: "", locationName: "", ownerName: "", email: "", pin: "", setupToken: "" };

export default function SetupForm({ requireToken }: { requireToken: boolean }) {
  const [values, setValues] = useState(empty);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function update(key: keyof typeof empty, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Postavljanje nije uspjelo.");
      const login = await fetch("/api/auth/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: result.userId, pin: values.pin }),
      });
      if (!login.ok) {
        window.location.href = "/login";
        return;
      }
      window.location.href = "/";
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Dogodila se pogreška.");
      setBusy(false);
    }
  }

  return (
    <main className="setup-shell">
      <section className="setup-card">
        <div className="brand">
          <div className="brand-mark">G</div>
          <div>
            <strong>GASTRO</strong>
            <span>MANAGER PRO</span>
          </div>
        </div>
        <div className="eyebrow">POČETNO POSTAVLJANJE</div>
        <h1>Postavite svoju tvrtku.</h1>
        <p className="setup-intro">
          Kreirajte glavni račun i prvu lokaciju. Ovaj obrazac dostupan je samo dok sustav nema nijednog korisnika.
        </p>
        <form onSubmit={submit}>
          <label>
            Naziv tvrtke
            <input
              required
              minLength={2}
              maxLength={100}
              value={values.companyName}
              onChange={(event) => update("companyName", event.target.value)}
              placeholder="Naziv vaše tvrtke"
            />
          </label>
          <label>
            Prva lokacija
            <input
              required
              minLength={2}
              maxLength={100}
              value={values.locationName}
              onChange={(event) => update("locationName", event.target.value)}
              placeholder="Npr. Restoran"
            />
          </label>
          <label>
            Ime i prezime vlasnika
            <input
              required
              minLength={2}
              maxLength={100}
              value={values.ownerName}
              onChange={(event) => update("ownerName", event.target.value)}
              placeholder="Ime i prezime"
            />
          </label>
          <label>
            E-mail <span className="optional">neobavezno</span>
            <input
              type="email"
              value={values.email}
              onChange={(event) => update("email", event.target.value)}
              placeholder="ime@tvrtka.hr"
            />
          </label>
          <label>
            Osobni PIN vlasnika
            <input
              required
              inputMode="numeric"
              autoComplete="off"
              pattern="[0-9]{4,6}"
              minLength={4}
              maxLength={6}
              value={values.pin}
              onChange={(event) => update("pin", event.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="4 do 6 znamenki"
            />
          </label>
          {requireToken ? (
            <label>
              Sigurnosni token
              <input
                required
                type="password"
                autoComplete="off"
                minLength={16}
                maxLength={200}
                value={values.setupToken}
                onChange={(event) => update("setupToken", event.target.value)}
                placeholder="Token iz postavki poslužitelja"
              />
            </label>
          ) : null}
          <p className="pin-hint">PIN će biti pohranjen kao siguran kriptografski sažetak, ne kao običan tekst.</p>
          {error ? <div className="form-error">{error}</div> : null}
          <button className="primary setup-submit" disabled={busy}>
            {busy ? "Postavljam sustav…" : "Kreiraj tvrtku i vlasnički račun"}
          </button>
        </form>
        <div className="setup-foot">GASTRO MANAGER PRO · SIGURNO POČETNO POSTAVLJANJE</div>
      </section>
    </main>
  );
}
