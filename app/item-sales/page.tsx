import { redirect } from "next/navigation";
import { ItemSalesBoard } from "@/app/item-sales/ItemSalesBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { loadItemSalesBoard } from "@/lib/food-cost";
import { canManageFoodCost } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function ItemSalesPage() {
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageFoodCost(user.role)) {
      return <StatusCard eyebrow="PRODAJA ARTIKALA" title="Pristup nije dopušten." body="Prodaju artikala vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const board = await loadItemSalesBoard(user, {});
    return (
      <AppShell user={user} active="sales" crumb="Prodaja artikala">
        <ItemSalesBoard board={board} />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Prodaja artikala čeka bazu." body="Primijenite ručni SQL prisma/manual/20261229180000_phase1_food_cost.sql u Supabase SQL editoru." href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("item-sales", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Prodaja artikala treba PostgreSQL i migraciju." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
