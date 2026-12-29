import { redirect } from "next/navigation";
import { RosterPlanBoard } from "@/app/roster-plan/RosterPlanBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { mondayOf, zagrebDay } from "@/lib/ops-rules";
import { canManageEmployees } from "@/lib/permissions";
import { loadRosterPlan } from "@/lib/roster-plan";

export const dynamic = "force-dynamic";

export default async function RosterPlanPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; location?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageEmployees(user.role)) {
      return <StatusCard eyebrow="PLAN RADA" title="Pristup nije dopušten." body="Plan rada vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const week = query.week && /^\d{4}-\d{2}-\d{2}$/.test(query.week) ? query.week : mondayOf(zagrebDay(new Date()));
    const board = await loadRosterPlan(user, { week, locationId: query.location });
    return (
      <AppShell user={user} active="roster" crumb="Raspored i prognoza">
        <RosterPlanBoard board={board} />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Plan rada čeka bazu." body="Primijenite ručni SQL prisma/manual/20261229200000_phase2_ops.sql u Supabase SQL editoru. Raspored i dalje radi." href="/schedule" action="Otvori raspored" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("roster-plan", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Plan rada treba PostgreSQL." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
