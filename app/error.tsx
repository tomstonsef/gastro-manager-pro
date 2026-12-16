"use client";

import { BrandLockup } from "@/components/ZapMark";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="setup-shell">
      <section className="setup-card">
        <BrandLockup />
        <div className="eyebrow">POGREŠKA</div>
        <h1>Nešto je pošlo po zlu.</h1>
        <p className="setup-intro">
          Osvježite stranicu. Ako se problem ponavlja, provjerite bazu podataka i postavke poslužitelja.
        </p>
        <button className="primary setup-submit" type="button" onClick={() => reset()}>
          Pokušaj ponovno
        </button>
      </section>
    </main>
  );
}
