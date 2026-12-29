import { redirect } from "next/navigation";
import { ForecastBoard } from "@/app/forecast/ForecastBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { defaultForecastWindow, loadForecastBoard } from "@/lib/forecast";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageFinance } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function ForecastPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; location?: string; hourDate?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageFinance(user.role)) {
      return <StatusCard eyebrow="PROGNOZA" title="Pristup nije dopušten." body="Prognozu prodaje vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const today = zagrebDay(new Date());
    const window = defaultForecastWindow(today);
    const from = query.from && /^\d{4}-\d{2}-\d{2}$/.test(query.from) ? query.from : window.from;
    const to = query.to && /^\d{4}-\d{2}-\d{2}$/.test(query.to) ? query.to : window.to;
    const board = await loadForecastBoard(user, { from, to, locationId: query.location, hourDate: query.hourDate || today });
    return (
      <AppShell user={user} active="forecast" crumb="Prognoza prodaje">
        <ForecastBoard board={board} />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Prognoza čeka dnevni promet." body="Prognoza čita RemarisDailySales. Ako tablica nedostaje, primijenite ručni SQL tjednog rezultata." href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("forecast", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Prognoza treba PostgreSQL." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
