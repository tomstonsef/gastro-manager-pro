import { redirect } from "next/navigation";
import { ClockAdminBoard } from "@/app/clock/ClockAdminBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { loadClockOverview, loadClockSetup } from "@/lib/clock-kiosk";
import { KIOSK_SQL } from "@/lib/clock-kiosk-rules";
import { zagrebDay } from "@/lib/ops-rules";

export const dynamic = "force-dynamic";

export default async function ClockPage({ searchParams }: { searchParams: Promise<{ date?: string; location?: string }> }) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const setup = await loadClockSetup(user);
    const overview = setup.overview && setup.keyReady
      ? await loadClockOverview(user, { date: query.date || zagrebDay(new Date()), locationId: query.location })
      : null;
    return (
      <AppShell user={user} active="clock" crumb="Prijava smjene">
        <ClockAdminBoard setup={setup} overview={overview} actorRole={user.role} />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Kiosk čeka bazu." body={`Primijenite ${KIOSK_SQL} u Supabase SQL editoru.`} href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("clock", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Prijava smjene treba PostgreSQL." />;
    }
    if (isAuthSecretError(error)) return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    throw error;
  }
}
