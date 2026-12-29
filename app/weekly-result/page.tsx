import { redirect } from "next/navigation";
import { WeeklyResultBoard } from "@/app/weekly-result/WeeklyResultBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageFinance } from "@/lib/permissions";
import { loadWeeklyResult, parseYearParam } from "@/lib/weekly-result";

export const dynamic = "force-dynamic";

export default async function WeeklyResultPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; week?: string; location?: string; tab?: string; basis?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageFinance(user.role)) {
      return <StatusCard eyebrow="TJEDNI REZULTAT" title="Pristup nije dopušten." body="Tjedni rezultat vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const today = zagrebDay(new Date());
    const year = parseYearParam(query.year ?? null, 2026);
    const bundle = await loadWeeklyResult(user, {
      year,
      week: query.week,
      locationId: query.location,
      today,
      basis: query.basis,
    });
    return (
      <AppShell user={user} active="weekly" crumb="Tjedni rezultat">
        <WeeklyResultBoard bundle={bundle} tab={query.tab ?? "pregled"} />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Tjedni rezultat čeka bazu." body="Primijenite migracije 20261229160000_weekly_result i 20261229170000_weekly_result_net_basis ili ručni SQL prisma/manual/20261229170000_weekly_result_net_basis.sql." href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("weekly-result", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Tjedni rezultat treba PostgreSQL i migraciju." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
