"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type Line = { id: string; name: string; unit: string; expected: number; counted: number | null };

export function MobileStocktakeBoard({
  stocktake,
}: {
  stocktake: { id: string; status: string; locationName: string; lines: Line[] };
}) {
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState(stocktake.lines);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const open = stocktake.status === "DRAFT";
  const visible = useMemo(() => {
    const folded = query.trim().toLocaleLowerCase("hr-HR");
    return folded ? lines.filter((line) => line.name.toLocaleLowerCase("hr-HR").includes(folded)) : lines;
  }, [lines, query]);
  const done = lines.filter((line) => line.counted !== null).length;

  async function save(lineId: string, value: string) {
    const counted = Number(value.replace(",", "."));
    if (!Number.isFinite(counted) || counted < 0) {
      setError("Količina nije ispravna.");
      return;
    }
    setBusyId(lineId);
    setError("");
    const response = await fetch(`/api/inventory/stocktakes/${stocktake.id}/count`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lineId, countedQuantity: counted }),
    });
    const result = await response.json().catch(() => ({}));
    setBusyId("");
    if (!response.ok) {
      setError(result.error || "Spremanje nije uspjelo.");
      return;
    }
    setLines((current) => current.map((line) => (line.id === lineId ? { ...line, counted } : line)));
  }

  return (
    <div className="mobile-stocktake">
      <p className="lead"><Link href="/inventura">Natrag</Link> · <Link href={`/inventory/stocktakes/${stocktake.id}`}>Klasični prikaz</Link></p>
      <h1 className="page-title">{stocktake.locationName}</h1>
      <p className="lead">{done} / {lines.length} artikala prebrojano. Unos je prilagođen mobitelu.</p>
      {error ? <div className="form-error">{error}</div> : null}
      <label className="mobile-stocktake-search">Traži artikl
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Naziv" />
      </label>
      <div className="stack">
        {visible.map((line) => (
          <article className="panel mobile-stocktake-card" key={line.id}>
            <strong>{line.name}</strong>
            <span>{line.unit} · očekivano {line.expected.toLocaleString("hr-HR")}</span>
            {open ? (
              <form
                className="mobile-stocktake-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const input = event.currentTarget.elements.namedItem("qty") as HTMLInputElement;
                  void save(line.id, input.value);
                }}
              >
                <input name="qty" inputMode="decimal" defaultValue={line.counted ?? ""} aria-label={`Prebrojano ${line.name}`} />
                <button className="primary" type="submit" disabled={busyId === line.id}>Spremi</button>
              </form>
            ) : (
              <span>Prebrojano: {line.counted ?? "—"}</span>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
