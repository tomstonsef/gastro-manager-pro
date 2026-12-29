import { redirect } from "next/navigation";
import { EracunBoard } from "@/app/eracun/EracunBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { loadEInvoiceBoard } from "@/lib/phase3";
import { PHASE3_SQL } from "@/lib/phase3-rules";
import { canImportEInvoice } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function EracunPage() {
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canImportEInvoice(user.role)) {
      return <StatusCard eyebrow="ERAČUN" title="Pristup nije dopušten." body="Uvoz eRačuna rade vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const board = await loadEInvoiceBoard(user);
    return (
      <AppShell user={user} active="eracun" crumb="eRačun">
        <EracunBoard board={board} />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="eRačun čeka bazu." body={`Primijenite ručni SQL ${PHASE3_SQL} u Supabase SQL editoru.`} href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("eracun", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="eRačun treba PostgreSQL i migraciju." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
