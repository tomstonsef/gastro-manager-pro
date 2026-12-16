import Image from "next/image";
import { redirect } from "next/navigation";
import { EditLocationForm, NewLocationForm } from "@/app/locations/LocationForms";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { canManageCompany } from "@/lib/permissions";
import { logoSrc } from "@/lib/brand";
import { listLocations } from "@/lib/staff";

export const dynamic = "force-dynamic";

export default async function LocationsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const locations = await listLocations(user);
    const canEdit = canManageCompany(user.role);
    return (
      <AppShell user={user} active="locations" crumb="Lokacije">
        <div className="eyebrow">LOKACIJE</div>
        <h1 className="page-title">Lokacije tvrtke</h1>
        <p className="lead">
          {canEdit
            ? "Jedna fizička lokacija može nositi znak Kitchen & Bar. Znakovi Street Food i palačinki nisu zasebne lokacije."
            : "Prikazane su samo lokacije koje su vam dodijeljene."}
        </p>
        {saved === "1" ? <div className="form-ok">Lokacija je spremljena.</div> : null}
        {canEdit ? <NewLocationForm /> : null}
        <div className="stack">
          {locations.map((location) => (
            <article className="panel" key={location.id}>
              {canEdit ? (
                <EditLocationForm location={location} />
              ) : (
                <div className="loc-row">
                  {logoSrc(location.logoKey) ? <Image className="loc-logo" src={logoSrc(location.logoKey) ?? ""} alt="" width={72} height={72} /> : null}
                  <div>
                    <strong>{location.name}</strong>
                    <p>{location.address || "Adresa nije unesena"}</p>
                    <span className="tag" style={location.accentColor ? { color: location.accentColor } : undefined}>{location.isActive ? "Aktivna" : "Neaktivna"}</span>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("locations", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Lokacije trebaju PostgreSQL." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
