import { redirect } from "next/navigation";
import { OrdersBoard } from "@/app/orders/OrdersBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { canManageInventory } from "@/lib/permissions";
import { PHASE2_MIGRATION_HINT } from "@/lib/phase2-rules";
import { listPurchaseOrders, loadOrderSuggestions, serializeOrder } from "@/lib/purchase-orders";

export const dynamic = "force-dynamic";

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ location?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageInventory(user.role)) {
      return <StatusCard eyebrow="NARUDŽBE" title="Pristup nije dopušten." body="Narudžbe vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const [board, orders] = await Promise.all([
      loadOrderSuggestions(user, query.location),
      listPurchaseOrders(user),
    ]);
    return (
      <AppShell user={user} active="orders" crumb="Narudžbe">
        <OrdersBoard
          locationId={query.location ?? ""}
          board={board}
          orders={orders.map((order) => serializeOrder({ ...order, supplier: null }))}
        />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Narudžbe čekaju bazu." body={PHASE2_MIGRATION_HINT} href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("orders", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Narudžbe trebaju PostgreSQL i migraciju." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
