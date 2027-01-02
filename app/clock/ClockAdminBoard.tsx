"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

type Setup = Awaited<ReturnType<typeof import("@/lib/clock-kiosk").loadClockSetup>>;
type Overview = Awaited<ReturnType<typeof import("@/lib/clock-kiosk").loadClockOverview>> | null;

export function ClockAdminBoard({ setup, overview, actorRole }: { setup: Setup; overview: Overview; actorRole: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [activateUrl, setActivateUrl] = useState("");
  const [busy, setBusy] = useState(false);

  async function post(url: string, body: unknown) {
    setBusy(true);
    setError("");
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(data.error || "Radnja nije uspjela.");
      return null;
    }
    router.refresh();
    return data;
  }

  async function onActivate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const data = await post("/api/clock/activate", { locationId: String(form.get("locationId") ?? ""), name: String(form.get("name") ?? "") });
    if (data?.activateUrl) setActivateUrl(data.activateUrl);
  }

  return (
    <div className="wolt-page">
      <div className="eyebrow">KIOSK · NN 55/24 · GDPR</div>
      <h1 className="page-title">Prijava smjene</h1>
      <p className="lead">Radnici se prijavljuju samo na kiosk tabletu ili skeniranjem QR koda. Nema biometrije ni GPS-a. Pregled vide samo osobe s posebnom ovlasti.</p>
      {error ? <div className="form-error">{error}</div> : null}
      {!setup.keyReady ? <div className="form-error">Nedostaje CLOCK_ENCRYPTION_KEY u Vercelu. Kiosk ne radi dok se ključ ne postavi.</div> : null}

      {setup.canActivate ? (
        <form className="employee-form" onSubmit={onActivate}>
          <h2>Aktivacija tableta</h2>
          <label>Lokacija
            <select name="locationId" required defaultValue={setup.locations[0]?.id ?? ""}>
              {setup.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
          </label>
          <label>Naziv uređaja<input name="name" placeholder="Kiosk Pogon" /></label>
          <button className="primary" type="submit" disabled={busy}>Aktiviraj kiosk</button>
          {activateUrl ? <p className="form-ok">Na tabletu otvorite: {activateUrl}</p> : null}
        </form>
      ) : (
        <p className="empty-note">Prijava i odjava rade se na kiosk tabletu u lokalu ili skeniranjem QR koda. Ovdje nema osobnih zapisa.</p>
      )}

      {setup.devices.length > 0 ? (
        <div className="stack">
          {setup.devices.map((device) => (
            <article className="panel" key={device.id}>
              <strong>{device.name}</strong>
              <span>{device.locationName} · {device.revokedAt ? "opozvan" : "aktivan"}</span>
              {setup.canActivate && !device.revokedAt ? (
                <button className="text-button" type="button" onClick={() => post("/api/clock/grant", { action: "revoke-kiosk", deviceId: device.id })}>Opozovi</button>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}

      {actorRole === "OWNER" ? (
        <form className="inline-form" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void post("/api/clock/grant", { userId: String(form.get("userId") ?? "") });
        }}>
          <label>Ovlast pregleda
            <select name="userId" defaultValue={setup.people[0]?.id ?? ""}>
              {setup.people.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}
            </select>
          </label>
          <button className="primary" type="submit" disabled={busy}>Dodijeli</button>
        </form>
      ) : null}
      {setup.grants.length > 0 ? (
        <div className="stack">
          <p className="lead">Pregled prijava imaju:</p>
          {setup.grants.map((row) => (
            <article className="panel" key={row.userId}>
              <strong>{row.fullName}</strong>
              {actorRole === "OWNER" ? (
                <button className="text-button" type="button" onClick={() => post("/api/clock/grant", { action: "revoke", userId: row.userId })}>Ukloni pristup</button>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}

      {overview ? (
        <>
          <h2 className="wolt-section">Pregled dana {overview.day}</h2>
          <form className="inline-form" method="get">
            <input type="date" name="date" defaultValue={overview.day} />
            <select name="location" defaultValue={overview.locationId ?? ""}>
              <option value="">Sve lokacije</option>
              {overview.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
            <button className="primary" type="submit">Prikaži</button>
          </form>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Osoba</th><th>Lokacija</th><th>Vrsta</th><th>Vrijeme</th><th>Kašnjenje</th><th>Ispravak</th></tr></thead>
              <tbody>
                {overview.rows.map((row) => (
                  <tr key={row.id}>
                    <td>{row.fullName}</td>
                    <td>{row.locationName}</td>
                    <td>{row.kind === "IN" ? "Dolazak" : "Odlazak"}</td>
                    <td>{row.time}</td>
                    <td>{row.lateMinutes > 0 ? `${row.lateMinutes} min` : "—"}</td>
                    <td>
                      <form className="inline-form" onSubmit={(event) => {
                        event.preventDefault();
                        const form = new FormData(event.currentTarget);
                        void post("/api/clock/correct", {
                          eventId: row.id,
                          startedAt: String(form.get("startedAt") ?? ""),
                          endedAt: String(form.get("endedAt") ?? "") || null,
                          reason: String(form.get("reason") ?? ""),
                        });
                      }}>
                        <input type="datetime-local" name="startedAt" required />
                        <input type="datetime-local" name="endedAt" />
                        <input name="reason" placeholder="Razlog" required />
                        <button className="text-button" type="submit">Ispravi</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2 className="wolt-section">Sati i prekovremeni</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Osoba</th><th>Od</th><th>Do</th><th>Minute</th><th>Vrsta</th></tr></thead>
              <tbody>
                {overview.hours.map((row) => (
                  <tr key={row.id}><td>{row.fullName}</td><td>{row.start}</td><td>{row.end}</td><td>{row.minutes}</td><td>{row.overtime ? "Prekovremeno" : "Rad"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2 className="wolt-section">Zakon o radu</h2>
          {overview.warnings.length === 0 ? <p className="empty-note">Nema upozorenja.</p> : overview.warnings.map((row, index) => (
            <p key={`${row.code}-${index}`}>{row.fullName}: {row.message}</p>
          ))}
          <form className="inline-form" action="/api/clock/pdf" method="get">
            <select name="userId" defaultValue={overview.people[0]?.id ?? ""}>
              {overview.people.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}
            </select>
            <input type="number" name="year" defaultValue={overview.day.slice(0, 4)} />
            <input type="number" name="month" min={1} max={12} defaultValue={Number(overview.day.slice(5, 7))} />
            <button className="primary" type="submit">PDF evidencija</button>
          </form>
        </>
      ) : setup.overview ? <p className="empty-note">Pregled čeka ključ enkripcije.</p> : null}
    </div>
  );
}
