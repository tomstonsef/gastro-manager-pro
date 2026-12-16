import Link from "next/link";
import { redirect } from "next/navigation";
import { createStocktakeAction } from "@/app/inventory/actions";
import { AppShell } from "@/components/AppShell";
import { InventoryNav } from "@/components/InventoryNav";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { listStocktakes } from "@/lib/inventory";
import { locationsFor } from "@/lib/ops";
import { canManageInventory } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function StocktakesPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const [stocktakes, locations] = await Promise.all([listStocktakes(user), locationsFor(user)]);
    return (
      <AppShell user={user} active="inventory" crumb="Inventure">
        <div className="eyebrow">SKLADIŠTE</div>
        <h1 className="page-title">Inventure</h1>
        <InventoryNav current="/inventory/stocktakes" />
        {error ? <div className="form-error">{error}</div> : null}
        {stocktakes.length === 0 ? <p className="empty-note">Nema inventura.</p> : (
          <div className="stack">
            {stocktakes.map((stocktake) => (
              <article className="panel" key={stocktake.id}>
                <Link href={`/inventory/stocktakes/${stocktake.id}`}><strong>{stocktake.location.name}</strong></Link>
                <span className="tag">{stocktake.status === "DRAFT" ? "U tijeku" : "Zaključena"}</span>
              </article>
            ))}
          </div>
        )}
        {canManageInventory(user.role) ? (
          <form className="inline-form" action={createStocktakeAction}>
            <select name="locationId" required defaultValue={locations[0]?.id ?? ""}>
              {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
            <button className="primary" type="submit">Nova inventura</button>
          </form>
        ) : null}
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("inventory/stocktakes", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Inventure trebaju migraciju faze 4." />;
    }
    if (isAuthSecretError(error)) return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    throw error;
  }
}
