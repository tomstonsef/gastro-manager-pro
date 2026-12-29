"use client";

import { useEffect, useState } from "react";

export function KioskBoard({ locationName }: { locationName: string }) {
  const [svg, setSvg] = useState("");
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      const response = await fetch("/api/kiosk/qr", { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!cancelled && response.ok) setSvg(data.svg || "");
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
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
    if (digit === "C") {
      setPin("");
      return;
    }
    if (digit === "OK") {
      if (pin.length >= 4) void submit(pin);
      return;
    }
    setPin((current) => (current.length >= 6 ? current : current + digit));
  }

  return (
    <main className="kiosk-shell">
      <p className="eyebrow">ZAP · {locationName}</p>
      <h1>Prijava i odjava</h1>
      <p>Skenirajte QR kod mobitelom ili upišite svoj PIN. Kod se mijenja svakih 30 sekundi.</p>
      <div className="kiosk-qr" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="kiosk-pin">{pin.replace(/./g, "•") || "PIN"}</div>
      <div className="kiosk-pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "OK"].map((key) => (
          <button key={key} type="button" onClick={() => press(key)} disabled={busy}>{key}</button>
        ))}
      </div>
      {message ? <p className="form-ok">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}
    </main>
  );
}
