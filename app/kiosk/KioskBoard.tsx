"use client";

import { useEffect, useState } from "react";
import { pinAfterKey } from "@/lib/clock-kiosk-rules";

export function KioskBoard({ locationName }: { locationName: string }) {
  const [svg, setSvg] = useState("");
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [qrError, setQrError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    async function refresh() {
      try {
        const response = await fetch("/api/kiosk/qr", { cache: "no-store" });
        const data = await response.json().catch(() => ({}));
        if (cancelled) return;
        if (!response.ok) {
          // Revoked or not activated: stop polling and say so instead of showing a stale code.
          setSvg("");
          setQrError(data.error || "QR kod nije dostupan. Obavijestite voditelja.");
          if (timer) clearInterval(timer);
          return;
        }
        setQrError("");
        setSvg(data.svg || "");
      } catch {
        if (!cancelled) setQrError("Nema veze s poslužiteljem. Pokušavamo ponovno.");
      }
    }
    void refresh();
    timer = setInterval(() => void refresh(), 5000);
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, []);

  async function submit(nextPin: string) {
    setBusy(true);
    setError("");
    setMessage("");
    const response = await fetch("/api/kiosk/clock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: nextPin }),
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

  function press(digit: string) {
    if (busy) return;
    if (digit === "OK") {
      if (pin.length >= 4) void submit(pin);
      return;
    }
    setPin((current) => pinAfterKey(current, digit));
  }

  return (
    <main className="kiosk-shell">
      <p className="eyebrow">ZAP · {locationName}</p>
      <h1>Prijava i odjava</h1>
      <p>Skenirajte QR kod mobitelom ili upišite svoj PIN. Kod se mijenja svakih 30 sekundi.</p>
      {qrError ? <p className="form-error">{qrError}</p> : <div className="kiosk-qr" dangerouslySetInnerHTML={{ __html: svg }} />}
      <div className="kiosk-pin">{pin.replace(/./g, "•") || "PIN"}</div>
      <div className="kiosk-pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "OK"].map((key) => (
          <button key={key} type="button" aria-label={key === "⌫" ? "Obriši znamenku" : key} onClick={() => press(key)} disabled={busy}>{key}</button>
        ))}
      </div>
      {message ? <p className="form-ok">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}
    </main>
  );
}
