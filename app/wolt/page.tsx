import { redirect } from "next/navigation";
import { WoltBoard } from "@/app/wolt/WoltBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { locationsFor } from "@/lib/ops";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageWolt } from "@/lib/permissions";
import { loadWolt } from "@/lib/wolt";
import { monthBounds, preferredWoltLocation, resolvePeriod } from "@/lib/wolt-rules";

export const dynamic = "force-dynamic";

export default async function WoltPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string; brand?: string; location?: string }> }) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageWolt(user.role)) {
      return <StatusCard eyebrow="WOLT" title="Pristup nije dopušten." body="Wolt promet i isplate vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const today = zagrebDay(new Date());
    const requested = resolvePeriod({ preset: query.period, from: query.from, to: query.to, today });
    const period = requested.ok ? requested : { ...monthBounds(today), preset: "month" as const };
    const [bundle, locations] = await Promise.all([
      loadWolt(user, {
        from: period.from,
        to: period.to,
        brandId: query.brand || undefined,
        locationId: query.location || undefined,
      }),
      locationsFor(user),
    ]);
    const preferred = preferredWoltLocation(locations);
    return (
      <AppShell user={user} active="wolt" crumb="Wolt">
        <WoltBoard
          writer={canManageWolt(user.role)}
          today={today}
          preset={period.preset}
          from={period.from}
          to={period.to}
          brandId={query.brand ?? ""}
          locationId={query.location ?? ""}
          periodError={requested.ok ? "" : requested.error}
          locations={locations}
          brands={bundle.brands}
          entries={bundle.entries}
          summary={bundle.summary}
          companyBrandCount={bundle.companyBrandCount}
          defaultLocationId={preferred?.id ?? ""}
        />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="WOLT" title="Wolt modul čeka bazu." body="Primijenite migraciju 20261216235000_wolt_module ili ručni SQL prisma/manual/20261216235000_wolt_module.sql. Do tada nema brendova ni prometa." href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("wolt", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Wolt treba PostgreSQL i migraciju wolt modula." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    throw error;
  }
}
