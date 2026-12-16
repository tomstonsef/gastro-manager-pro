import { redirect } from "next/navigation";
import { CompanyForm } from "@/app/company/CompanyForm";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { canManageCompany } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function CompanyPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageCompany(user.role)) redirect("/");
    return (
      <AppShell user={user} active="company" crumb="Tvrtka">
        <div className="eyebrow">TVRTKA</div>
        <h1 className="page-title">{user.companyName}</h1>
        <p className="lead">Naziv je vidljiv svim zaposlenicima ove tvrtke. Adresa za prijavu ostaje ista.</p>
        {saved === "1" ? <div className="form-ok">Naziv je spremljen.</div> : null}
        <CompanyForm name={user.companyName} />
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("company", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Podaci tvrtke trebaju PostgreSQL." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
