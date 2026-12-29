import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isMissingRelation } from "@/lib/errors";
import { loadAllergenBoard } from "@/lib/phase3";
import { EU_ALLERGEN_LABELS, PHASE3_SQL } from "@/lib/phase3-rules";
import { canManageFoodCost } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function AllergensPrintPage({ searchParams }: { searchParams: Promise<{ brand?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!canManageFoodCost(user.role)) redirect("/");
  const query = await searchParams;
  try {
    const board = await loadAllergenBoard(user, query.brand);
    const brandName = board.brands.find((brand) => brand.id === board.brandId)?.name ?? "Svi brendovi";
    return (
      <main className="haccp-print allergen-print">
        <header>
          <p className="eyebrow">EU 1169/2011 · 14 ALERGENA</p>
          <h1>{user.companyName}</h1>
          <p>{brandName}</p>
          <p>Popis alergena po jelima. Izvedeno iz namirnica i podreceptura.</p>
        </header>
        <table>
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
      </main>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <main className="haccp-print"><p>Primijenite {PHASE3_SQL}.</p></main>;
    }
    throw error;
  }
}
