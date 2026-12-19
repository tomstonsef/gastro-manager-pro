import { redirect } from "next/navigation";
import { PrimkeForm } from "@/app/primke/PrimkeForm";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { listSuppliers } from "@/lib/inventory";
import { locationsFor } from "@/lib/ops";
import { zagrebDay } from "@/lib/ops-rules";
import { canCreateGoodsReceipt } from "@/lib/permissions";
import { listReceiptDocuments, listReceiptInventoryItems } from "@/lib/primke";

export const dynamic = "force-dynamic";

export default async function NewPrimkaPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canCreateGoodsReceipt(user.role)) redirect("/primke");
    const [locations, suppliers, items, documents] = await Promise.all([
      locationsFor(user),
      listSuppliers(user),
      listReceiptInventoryItems(user),
      listReceiptDocuments(user),
    ]);
    const preferred = locations.find((location) => location.name === "Pogon") ?? locations.find((location) => location.name === "Zap Kitchen and Bar") ?? locations[0];
    return (
      <AppShell user={user} active="primke" crumb="Nova primka">
        <div className="eyebrow">PRIMKE</div>
        <h1 className="page-title">Nova primka</h1>
        {query.error ? <div className="form-error">{query.error}</div> : null}
        {locations.length === 0 ? (
          <p className="empty-note">Najprije dodajte aktivnu lokaciju.</p>
        ) : (
          <PrimkeForm
            today={zagrebDay(new Date())}
            locations={locations}
            suppliers={suppliers}
            items={items}
            documents={documents}
            defaultLocationId={preferred?.id ?? ""}
          />
        )}
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="PRIMKE" title="Modul primki čeka bazu." body="Primijenite migraciju 20261219153000_primke_module ili ručni SQL prisma/manual/20261219153000_primke_module.sql." href="/primke" action="Natrag" />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("primke/new", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Nova primka treba PostgreSQL i migraciju modula primki." href="/" action="Natrag" />;
    }
    if (isAuthSecretError(error)) return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    throw error;
  }
}
