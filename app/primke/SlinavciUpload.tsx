"use client";

import { useState, type FormEvent } from "react";
import { SLINAVAC_ACCEPT } from "@/lib/slinavci-rules";

export function SlinavciUpload({
  locations,
  defaultLocationId,
  enabled,
}: {
  locations: { id: string; name: string }[];
  defaultLocationId: string;
  enabled: boolean;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    const response = await fetch("/api/slinavci", { method: "POST", body: new FormData(form) });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      setError(result.error || "Učitavanje računa nije uspjelo.");
      setBusy(false);
      return;
    }
    window.location.href = "/primke?tab=slinavci";
  }

  return (
    <form className="employee-form slinavac-upload" onSubmit={onSubmit}>
      <h2>Slikaj ili učitaj račun</h2>
      <p className="lead">Svi računi koji nisu e-Računi (papirnati, gotovinski, R1 i ostali računi), uključujući račune iz Tommyja, Studenca, Feniksa i ostalih maloprodaja. Nakon učitavanja asistent odmah dobiva sken za unos nacrta u Remaris.</p>
      <label>
        Lokal
        <select name="locationId" defaultValue={defaultLocationId}>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>{location.name}</option>
          ))}
        </select>
      </label>
      <label>
        Fotografija s kamere
        <input name="file" type="file" accept={SLINAVAC_ACCEPT} capture="environment" disabled={!enabled || busy} />
      </label>
      <label>
        Ili odaberite više datoteka
        <input name="files" type="file" accept={SLINAVAC_ACCEPT} multiple disabled={!enabled || busy} />
      </label>
      {enabled ? null : <p className="empty-note">Datoteka se ne može prenijeti dok arhiva nije povezana.</p>}
      {error ? <div className="form-error">{error}</div> : null}
      <button className="primary" type="submit" disabled={!enabled || busy}>{busy ? "Učitavanje…" : "Učitaj račun"}</button>
    </form>
  );
}
