"use client";

import Image from "next/image";
import { useState, type FormEvent } from "react";
import { saveLocationAction } from "@/app/locations/actions";
import { LOCATION_LOGOS, logoSrc } from "@/lib/brand";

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
      <BrandFields logoKey="" accentColor="" />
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
  location: { id: string; name: string; address: string | null; isActive: boolean; logoKey: string | null; accentColor: string | null };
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
      <BrandFields logoKey={location.logoKey ?? ""} accentColor={location.accentColor ?? ""} />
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

function BrandFields({ logoKey, accentColor }: { logoKey: string; accentColor: string }) {
  const [key, setKey] = useState(logoKey);
  const [color, setColor] = useState(accentColor);
  const src = logoSrc(key);
  return (
    <>
      <select name="logoKey" value={key} onChange={(event) => {
        const next = event.target.value;
        setKey(next);
        const preset = LOCATION_LOGOS.find((logo) => logo.key === next);
        if (preset && !color) setColor(preset.accent);
      }}>
        <option value="">Bez znaka</option>
        {LOCATION_LOGOS.map((logo) => <option key={logo.key} value={logo.key}>{logo.label}</option>)}
      </select>
      <input name="accentColor" value={color} onChange={(event) => setColor(event.target.value)} placeholder="#14205A" maxLength={7} aria-label="Naglasna boja" />
      {src ? <Image className="loc-logo" src={src} alt="" width={72} height={72} style={/^#[0-9a-fA-F]{6}$/.test(color) ? { boxShadow: `inset 0 0 0 3px ${color}` } : undefined} /> : null}
    </>
  );
}
