import { redirect } from "next/navigation";
import { AllergensBoard } from "@/app/allergens/AllergensBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { loadAllergenBoard } from "@/lib/phase3";
import { PHASE3_SQL } from "@/lib/phase3-rules";
import { canManageFoodCost } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function AllergensPage({ searchParams }: { searchParams: Promise<{ brand?: string }> }) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageFoodCost(user.role)) {
      return <StatusCard eyebrow="ALERGENI" title="Pristup nije dopušten." body="Alergene vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const board = await loadAllergenBoard(user, query.brand);
    return (
      <AppShell user={user} active="allergens" crumb="Alergeni">
        <AllergensBoard board={board} />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Alergeni čekaju bazu." body={`Primijenite ručni SQL ${PHASE3_SQL} nakon faze 1 receptura.`} href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("allergens", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Alergeni trebaju PostgreSQL i migraciju." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
