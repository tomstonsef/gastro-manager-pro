"use client";

import { useState } from "react";

export default function SetupForm() {
  const [values, setValues] = useState({ companyName: "", locationName: "", ownerName: "", email: "", pin: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function update(key: keyof typeof values, value: string) {
    setValues(current => ({ ...current, [key]: value }));
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Postavljanje nije uspjelo.");
      const login = await fetch("/api/auth/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: result.userId, pin: values.pin }) });
      if (!login.ok) throw new Error("Tvrtka je kreirana. Prijava nije uspjela; pokušajte se prijaviti ponovno.");
      window.location.href = "/";
    } catch (e) {
      setError(e instanceof Error ? e.message : "Dogodila se pogreška.");
    } finally { setBusy(false); }
  }
  return <main className="setup-shell"><section className="setup-card"><div className="brand"><div className="brand-mark">G</div><div><strong>GASTRO</strong><span>MANAGER PRO</span></div></div><div className="eyebrow">POČETNO POSTAVLJANJE</div><h1>Postavite svoju tvrtku.</h1><p className="setup-intro">Kreirajte glavni račun i prvu lokaciju. Ovaj obrazac dostupan je samo dok sustav nema nijednog korisnika.</p><form onSubmit={submit}><label>Naziv tvrtke<input required minLength={2} maxLength={100} value={values.companyName} onChange={e=>update("companyName",e.target.value)} placeholder="Naziv vaše tvrtke"/></label><label>Prva lokacija<input required minLength={2} maxLength={100} value={values.locationName} onChange={e=>update("locationName",e.target.value)} placeholder="Npr. Restoran"/></label><label>Ime i prezime vlasnika<input required minLength={2} maxLength={100} value={values.ownerName} onChange={e=>update("ownerName",e.target.value)} placeholder="Ime i prezime"/></label><label>E-mail <span className="optional">neobavezno</span><input type="email" value={values.email} onChange={e=>update("email",e.target.value)} placeholder="ime@tvrtka.hr"/></label><label>Osobni PIN vlasnika<input required inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} value={values.pin} onChange={e=>update("pin",e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="6 znamenki"/></label><p className="pin-hint">PIN će biti pohranjen kao siguran kriptografski sažetak, ne kao običan tekst.</p>{error&&<div className="form-error">{error}</div>}<button className="primary setup-submit" disabled={busy}>{busy?"Postavljam sustav…":"Kreiraj tvrtku i vlasnički račun"}</button></form><div className="setup-foot">GASTRO MANAGER PRO · SIGURNO POČETNO POSTAVLJANJE</div></section></main>;
}