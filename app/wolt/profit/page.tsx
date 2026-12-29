import { redirect } from "next/navigation";
import { WoltProfitBoard } from "@/app/wolt/profit/WoltProfitBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { mondayOf, zagrebDay } from "@/lib/ops-rules";
import { canManageWolt } from "@/lib/permissions";
import { loadWoltProfit } from "@/lib/wolt-profit";

export const dynamic = "force-dynamic";

export default async function WoltProfitPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; brand?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageWolt(user.role)) {
      return <StatusCard eyebrow="WOLT" title="Pristup nije dopušten." body="Wolt zaradu vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const week = query.week && /^\d{4}-\d{2}-\d{2}$/.test(query.week) ? query.week : mondayOf(zagrebDay(new Date()));
    const board = await loadWoltProfit(user, { week, brandId: query.brand });
    return (
      <AppShell user={user} active="woltprofit" crumb="Wolt / Zarada">
        <WoltProfitBoard board={board} />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Wolt zarada čeka bazu." body="Trebaju Wolt financije, prodaja artikala i recepture. Primijenite postojeće ručne SQL datoteke ako moduli još nisu u bazi." href="/wolt" action="Natrag na Wolt" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("wolt-profit", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Wolt zarada treba PostgreSQL." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
