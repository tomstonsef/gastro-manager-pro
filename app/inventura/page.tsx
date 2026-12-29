import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { InventoryNav } from "@/components/InventoryNav";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { listStocktakes } from "@/lib/inventory";
import { canManageInventory } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function MobileStocktakeIndexPage() {
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageInventory(user.role)) {
      return <StatusCard eyebrow="INVENTURA" title="Pristup nije dopušten." body="Inventuru na mobitelu vode vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const stocktakes = await listStocktakes(user);
    const open = stocktakes.filter((row) => row.status === "DRAFT");
    return (
      <AppShell user={user} active="inventory" crumb="Inventura na mobitelu">
        <div className="eyebrow">SKLADIŠTE</div>
        <h1 className="page-title">Brzi unos inventure</h1>
        <InventoryNav current="/inventura" />
        <p className="lead">Otvorite inventuru i unosite količine jednu po jednu. Zaključivanje ostaje na klasičnoj stranici inventure.</p>
        {open.length === 0 ? <p className="empty-note">Nema otvorene inventure. Otvorite je na <Link href="/inventory/stocktakes">Inventure</Link>.</p> : (
          <div className="stack">
            {open.map((stocktake) => (
              <article className="panel" key={stocktake.id}>
                <Link href={`/inventura/${stocktake.id}`}><strong>{stocktake.location.name}</strong></Link>
                <span className="tag">U tijeku</span>
              </article>
            ))}
          </div>
        )}
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("inventura", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Inventura treba migraciju skladišta." />;
    }
    if (isAuthSecretError(error)) return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    throw error;
  }
}
