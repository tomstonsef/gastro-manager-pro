import { redirect } from "next/navigation";
import { MenuEngineeringBoard } from "@/app/menu-engineering/MenuEngineeringBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { loadMenuEngineering } from "@/lib/phase3";
import { PHASE3_SQL } from "@/lib/phase3-rules";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageFoodCost } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function MenuEngineeringPage({
  searchParams,
}: {
  searchParams: Promise<{ grain?: string; date?: string; location?: string; brand?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageFoodCost(user.role)) {
      return <StatusCard eyebrow="MENU ENGINEERING" title="Pristup nije dopušten." body="Menu engineering vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const report = await loadMenuEngineering(user, {
      grain: query.grain === "month" ? "month" : "week",
      date: query.date || zagrebDay(new Date()),
      locationId: query.location,
      brandId: query.brand,
    });
    return (
      <AppShell user={user} active="menu" crumb="Menu engineering">
        <MenuEngineeringBoard report={report} />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Menu engineering čeka bazu." body={`Primijenite ručni SQL ${PHASE3_SQL} i fazu 1 (recepture) u Supabase SQL editoru.`} href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("menu-engineering", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Menu engineering treba PostgreSQL i migraciju." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
