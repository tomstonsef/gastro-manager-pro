import { notFound, redirect } from "next/navigation";
import { MobileStocktakeBoard } from "@/app/inventura/[id]/MobileStocktakeBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { getStocktake } from "@/lib/inventory";
import { canManageInventory } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function MobileStocktakePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageInventory(user.role)) {
      return <StatusCard eyebrow="INVENTURA" title="Pristup nije dopušten." body="Inventuru na mobitelu vode vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const stocktake = await getStocktake(user, id);
    if (!stocktake) notFound();
    return (
      <AppShell user={user} active="inventory" crumb="Inventura na mobitelu">
        <MobileStocktakeBoard
          stocktake={{
            id: stocktake.id,
            status: stocktake.status,
            locationName: stocktake.location.name,
            lines: stocktake.lines.map((line) => ({
              id: line.id,
              name: line.item.name,
              unit: line.item.unit,
              expected: Number(line.expectedQuantity),
              counted: line.countedQuantity === null ? null : Number(line.countedQuantity),
            })),
          }}
        />
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("inventura-detail", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Inventura treba migraciju skladišta." />;
    }
    if (isAuthSecretError(error)) return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    throw error;
  }
}
