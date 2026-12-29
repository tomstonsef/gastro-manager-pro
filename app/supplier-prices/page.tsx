import { redirect } from "next/navigation";
import { SupplierPricesBoard } from "@/app/supplier-prices/SupplierPricesBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { loadSupplierPricesBoard } from "@/lib/food-cost";
import { canManageFoodCost } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function SupplierPricesPage({
  searchParams,
}: {
  searchParams: Promise<{ article?: string; supplier?: string; generic?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageFoodCost(user.role)) {
      return <StatusCard eyebrow="CIJENE" title="Pristup nije dopušten." body="Cijene dobavljača vide vlasnik, administrator i voditelj." href="/" action="Natrag" />;
    }
    const article = query.article?.trim() ?? "";
    const supplier = query.supplier?.trim() ?? "";
    const showGeneric = query.generic === "1";
    const board = await loadSupplierPricesBoard(user, { article, supplier, showGeneric });
    return (
      <AppShell user={user} active="prices" crumb="Cijene dobavljača">
        <SupplierPricesBoard board={board} article={article} supplier={supplier} />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Cijene dobavljača čekaju bazu." body="Primijenite ručni SQL prisma/manual/20261229190000_generic_article_alerts.sql u Supabase SQL editoru." href="/" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("supplier-prices", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Cijene dobavljača trebaju PostgreSQL i migraciju." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
