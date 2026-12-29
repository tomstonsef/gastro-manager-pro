import { redirect } from "next/navigation";
import { RecipeDetail } from "@/app/recipes/[id]/RecipeDetail";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { FoodCostError, loadRecipeDetail } from "@/lib/food-cost";
import { canManageFoodCost } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function RecipeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageFoodCost(user.role)) {
      return <StatusCard eyebrow="RECEPTURE" title="Pristup nije dopušten." body="Recepture vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const detail = await loadRecipeDetail(user, id);
    return (
      <AppShell user={user} active="recipes" crumb="Receptura">
        <RecipeDetail detail={detail} />
      </AppShell>
    );
  } catch (error) {
    if (error instanceof FoodCostError) {
      return <StatusCard eyebrow="RECEPTURE" title="Receptura nije pronađena." body={error.message} href="/recipes" action="Natrag" />;
    }
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Recepture čekaju bazu." body="Primijenite ručni SQL prisma/manual/20261229180000_phase1_food_cost.sql u Supabase SQL editoru." href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("recipe-detail", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Recepture trebaju PostgreSQL i migraciju." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
