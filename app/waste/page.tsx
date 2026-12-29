import { redirect } from "next/navigation";
import { WasteBoard } from "@/app/waste/WasteBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { mondayOf, zagrebDay } from "@/lib/ops-rules";
import { canLogWaste } from "@/lib/permissions";
import { PHASE2_MIGRATION_HINT } from "@/lib/phase2-rules";
import { loadWasteBoard } from "@/lib/waste";

export const dynamic = "force-dynamic";

export default async function WastePage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; location?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canLogWaste(user.role)) {
      return <StatusCard eyebrow="OTPAD" title="Pristup nije dopušten." body="Otpad mogu unositi zaposlenici i voditelji." href="/" action="Natrag" />;
    }
    const week = query.week && /^\d{4}-\d{2}-\d{2}$/.test(query.week) ? query.week : mondayOf(zagrebDay(new Date()));
    const board = await loadWasteBoard(user, { week, locationId: query.location });
    return (
      <AppShell user={user} active="waste" crumb="Otpad">
        <WasteBoard board={board} today={zagrebDay(new Date())} defaultLocationId={user.locationIds[0] ?? board.locations[0]?.id ?? ""} />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Otpad čeka bazu." body={PHASE2_MIGRATION_HINT} href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("waste", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Otpad treba PostgreSQL i migraciju." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
