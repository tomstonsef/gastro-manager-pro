"use client";

import { useState } from "react";
import { SLINAVAC_STATUSES, SLINAVAC_STATUS_LABELS, type SlinavacStatus } from "@/lib/slinavci-rules";

export function SlinavciCardActions({
  id,
  status,
  remarisDocNumber,
  reviewNote,
}: {
  id: string;
  status: SlinavacStatus;
  remarisDocNumber: string | null;
  reviewNote: string | null;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [nextStatus, setNextStatus] = useState<SlinavacStatus>(status);
  const [docNumber, setDocNumber] = useState(remarisDocNumber ?? "");
  const [note, setNote] = useState(reviewNote ?? "");

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/slinavci/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      setError(result.error || "Status nije spremljen.");
      setBusy(false);
      return;
    }
    window.location.reload();
  }

  async function remove() {
    if (!window.confirm("Obrisati ovaj slinavac i originalni sken?")) return;
    setBusy(true);
    setError("");
    const response = await fetch(`/api/slinavci/${id}`, { method: "DELETE" });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      setError(result.error || "Brisanje nije uspjelo.");
      setBusy(false);
      return;
    }
    window.location.reload();
  }

  return (
    <div className="slinavac-actions">
      <label>
        Status
        <select value={nextStatus} onChange={(event) => setNextStatus(event.target.value as SlinavacStatus)} disabled={busy}>
          {SLINAVAC_STATUSES.map((value) => (
            <option key={value} value={value}>{SLINAVAC_STATUS_LABELS[value]}</option>
          ))}
        </select>
      </label>
      <label>
        Remaris Br.
        <input value={docNumber} onChange={(event) => setDocNumber(event.target.value)} maxLength={40} disabled={busy} />
      </label>
      <label>
        Bilješka
        <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} disabled={busy} />
      </label>
      <div className="slinavac-action-buttons">
        <button className="primary" type="button" disabled={busy} onClick={() => patch({ status: nextStatus, remarisDocNumber: docNumber, reviewNote: note })}>
          Spremi status
        </button>
        {status !== "POSTED" ? (
          <button className="primary" type="button" disabled={busy} onClick={() => patch({ status: "POSTED", remarisDocNumber: docNumber, reviewNote: note })}>
            Označi provedeno
          </button>
        ) : null}
        <a className="primary slinavac-download" href={`/api/slinavci/${id}/file`} target="_blank" rel="noreferrer">Preuzmi sken</a>
        <button className="primary primke-danger" type="button" disabled={busy} onClick={remove}>Obriši</button>
      </div>
      {error ? <div className="form-error">{error}</div> : null}
    </div>
  );
}
