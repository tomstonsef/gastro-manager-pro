import { redirect } from "next/navigation";
import { WoltFinanceBoard } from "@/app/wolt/financije/WoltFinanceBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageWolt } from "@/lib/permissions";
import { loadWoltFinance, loadWoltFinanceOrders } from "@/lib/wolt-finance";
import { resolveFinanceFilter } from "@/lib/wolt-finance-rules";

export const dynamic = "force-dynamic";

export default async function WoltFinancePage({
  searchParams,
}: {
  searchParams: Promise<{
    preset?: string;
    from?: string;
    to?: string;
    year?: string;
    month?: string;
    brand?: string;
    tab?: string;
    period?: string;
    page?: string;
  }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageWolt(user.role)) {
      return <StatusCard eyebrow="WOLT" title="Pristup nije dopušten." body="Wolt financije vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const today = zagrebDay(new Date());
    const requested = resolveFinanceFilter({
      preset: query.preset,
      from: query.from,
      to: query.to,
      year: query.year,
      month: query.month,
      brand: query.brand,
      today,
    });
    const fallback = resolveFinanceFilter({ preset: "year", today });
    const filter = requested.ok ? requested.filter : (fallback.ok ? fallback.filter : { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31`, preset: "year" as const, year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) });
    const bundle = await loadWoltFinance(user, filter);
    const selectedId = query.period && bundle.periods.some((period) => period.id === query.period) ? query.period : "";
    const page = Math.max(Number(query.page ?? "1") || 1, 1);
    const orders = selectedId ? await loadWoltFinanceOrders(user, { periodId: selectedId, page }) : null;
    return (
      <AppShell user={user} active="wolt" crumb="Wolt / Financije">
        <WoltFinanceBoard
          bundle={bundle}
          tab={query.tab ?? "pregled"}
          periodId={selectedId}
          page={page}
          orders={orders}
          filterError={requested.ok ? "" : requested.error}
        />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="WOLT" title="Wolt financije čekaju bazu." body="Primijenite migraciju 20261229150000_wolt_finance ili ručni SQL prisma/manual/20261229150000_wolt_finance.sql." href="/wolt" action="Natrag na Wolt" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("wolt-finance", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Wolt financije trebaju PostgreSQL i migraciju." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    throw error;
  }
}
