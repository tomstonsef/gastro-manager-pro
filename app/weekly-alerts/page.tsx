import { redirect } from "next/navigation";
import { WeeklyAlertsBoard } from "@/app/weekly-alerts/WeeklyAlertsBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { loadWeeklyAlerts } from "@/lib/phase3";
import { canManageFinance } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function WeeklyAlertsPage({ searchParams }: { searchParams: Promise<{ location?: string }> }) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageFinance(user.role)) {
      return <StatusCard eyebrow="TJEDNA UPOZORENJA" title="Pristup nije dopušten." body="Sažetak vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const summary = await loadWeeklyAlerts(user, { locationId: query.location });
    return (
      <AppShell user={user} active="weekly" crumb="Tjedna upozorenja">
        <WeeklyAlertsBoard summary={summary} />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Tjedna upozorenja čekaju bazu." body="Primijenite SQL tjednog rezultata, faze 2 i prisma/manual/20261229210000_phase3_ops.sql." href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("weekly-alerts", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Sažetak treba PostgreSQL." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
