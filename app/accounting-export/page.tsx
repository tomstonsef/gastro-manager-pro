import { redirect } from "next/navigation";
import { AccountingExportForm } from "@/app/accounting-export/AccountingExportForm";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { defaultAccountingPeriod, previewAccountingExport } from "@/lib/accounting-export";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { leaveLocations } from "@/lib/leave";
import { canExportAccounting } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function AccountingExportPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string; locationId?: string }>;
}) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canExportAccounting(user.role)) redirect("/");
    const fallback = defaultAccountingPeriod();
    const year = Number(query.year) || fallback.year;
    const month = Number(query.month) || fallback.month;
    const locations = await leaveLocations(user);
    const locationId = query.locationId && locations.some((row) => row.id === query.locationId) ? query.locationId : "";
    const preview = await previewAccountingExport(user, { year, month, locationId: locationId || undefined });
    return (
      <AppShell user={user} active="accounting" crumb="Paket za knjigovodstvo">
        <div className="eyebrow">KNJIGOVODSTVO</div>
        <h1 className="page-title">Paket za knjigovodstvo</h1>
        <p className="lead">Jedan ZIP za LIMANI d.o.o. s evidencijama NN 55/2024, sažetkom sati, odobrenim odsustvima i poslovnim dokumentima.</p>
        <AccountingExportForm
          year={year}
          month={month}
          locationId={locationId}
          locations={locations}
          preview={preview}
        />
      </AppShell>
    );
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Tablice odsustava još nisu u bazi." body="Primijenite migraciju 20261219230000_leave_accounting." />;
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("accounting-export", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Paket za knjigovodstvo treba PostgreSQL." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
