"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EU_ALLERGEN_LABELS, EU_ALLERGEN_SHORT, type EuAllergenCode } from "@/lib/phase3-rules";

type Board = Awaited<ReturnType<typeof import("@/lib/phase3").loadAllergenBoard>>;

export function AllergensBoard({ board }: { board: Board }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const brandQuery = board.brandId ? `?brand=${board.brandId}` : "";

  async function save(ingredientId: string, allergens: EuAllergenCode[]) {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/allergens/ingredients/${ingredientId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allergens }),
    });
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(result.error || "Spremanje nije uspjelo.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="wolt-page">
      <div className="eyebrow">ALERGENI · EU 1169/2011</div>
      <h1 className="page-title">Alergeni na recepturama</h1>
      <p className="lead">Označite 14 EU alergena na namirnici. Jelo ih nasljeđuje iz sastojaka i podreceptura. Popis je informativan i ne zamjenjuje označavanje na jelovniku.</p>
      {error ? <div className="form-error">{error}</div> : null}
      <form className="inline-form" method="get">
        <label>Brend
          <select name="brand" defaultValue={board.brandId ?? ""}>
            <option value="">Svi brendovi</option>
            {board.brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
          </select>
        </label>
        <button className="primary" type="submit">Prikaži</button>
      </form>
      <p className="lead">
        <Link href={`/allergens/print${brandQuery}`}>Ispis jelovnika</Link>
        {" · "}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href={`/api/allergens/export${brandQuery}`}>Izvoz Excel</a>
        {" · "}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href={`/api/allergens/export?format=wolt${board.brandId ? `&brand=${board.brandId}` : ""}`}>Izvoz za Wolt jelovnik</a>
      </p>
      <h2 className="wolt-section">Namirnice</h2>
      <div className="stack">
        {board.ingredients.map((item) => (
          <article className="panel" key={item.id}>
            <strong>{item.name}</strong>
            <span className="hours-meta">{item.unit}</span>
            <div className="allergen-grid">
              {board.allergens.map((code) => {
                const checked = item.allergens.includes(code);
                return (
                  <label className="check" key={code}>
                    <input
                      type="checkbox"
                      defaultChecked={checked}
                      disabled={busy}
                      onChange={(event) => {
                        const next = event.currentTarget.checked
                          ? [...item.allergens, code]
                          : item.allergens.filter((value) => value !== code);
                        void save(item.id, next);
                      }}
                    />
                    {EU_ALLERGEN_SHORT[code]}
                  </label>
                );
              })}
            </div>
          </article>
        ))}
      </div>
      <h2 className="wolt-section">Jela</h2>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Jelo</th><th>Brend</th><th>Alergeni</th></tr></thead>
          <tbody>
            {board.dishes.map((dish) => (
              <tr key={dish.id}>
                <td>{dish.name}</td>
                <td>{dish.brandName}</td>
                <td>{dish.allergens.length ? dish.allergens.map((code) => EU_ALLERGEN_LABELS[code]).join(", ") : "Nema deklariranih alergena"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
