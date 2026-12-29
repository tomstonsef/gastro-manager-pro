import { redirect } from "next/navigation";
import { FoodCostBoard } from "@/app/food-cost/FoodCostBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { loadFoodCostReport } from "@/lib/food-cost";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageFoodCost } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function FoodCostPage({
  searchParams,
}: {
  searchParams: Promise<{ grain?: string; date?: string; location?: string; brand?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageFoodCost(user.role)) {
      return <StatusCard eyebrow="FOOD COST" title="Pristup nije dopušten." body="Food cost vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const report = await loadFoodCostReport(user, {
      grain: query.grain === "month" ? "month" : "week",
      date: query.date || zagrebDay(new Date()),
      locationId: query.location,
      brandId: query.brand,
    });
    return (
      <AppShell user={user} active="foodcost" crumb="Food cost">
        <FoodCostBoard report={report} />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Food cost čeka bazu." body="Primijenite ručni SQL prisma/manual/20261229180000_phase1_food_cost.sql u Supabase SQL editoru." href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("food-cost", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Food cost treba PostgreSQL i migraciju." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
