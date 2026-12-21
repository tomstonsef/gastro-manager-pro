import { redirect } from "next/navigation";
import { SupplierSpendingBoard } from "@/app/supplier-spending/SupplierSpendingBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageSupplierSpending } from "@/lib/permissions";
import { loadSupplierSpending } from "@/lib/supplier-spending";
import { currentSpendPeriod, parseYearMonth } from "@/lib/supplier-spending-rules";

export const dynamic = "force-dynamic";

export default async function SupplierSpendingPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string; search?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageSupplierSpending(user.role)) {
      return <StatusCard eyebrow="POTROŠNJA" title="Pristup nije dopušten." body="Potrošnju dobavljača vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const fallback = currentSpendPeriod(zagrebDay(new Date()));
    const period = parseYearMonth(query.year, query.month, fallback) ?? fallback;
    const search = query.search?.trim() ?? "";
    const bundle = await loadSupplierSpending(user, period, search);
    return (
      <AppShell user={user} active="spending" crumb="Potrošnja dobavljača">
        <SupplierSpendingBoard initial={bundle} search={search} />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Potrošnja dobavljača čeka bazu." body="Primijenite migraciju 20261221140000_remaris_supplier_spend ili ručni SQL prisma/manual/20261221140000_remaris_supplier_spend.sql." href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("supplier-spending", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Potrošnja dobavljača treba PostgreSQL." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
