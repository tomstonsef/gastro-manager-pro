import { redirect } from "next/navigation";
import { NoticeForm } from "@/app/notices/NoticeForm";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { listNotices, locationsFor } from "@/lib/ops";
import { canManageEmployees } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function NoticesPage() {
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const [notices, locations] = await Promise.all([listNotices(user), locationsFor(user)]);
    return (
      <AppShell user={user} active="notices" crumb="Obavijesti">
        <div className="eyebrow">OBAVIJESTI</div>
        <h1 className="page-title">Interne obavijesti</h1>
        <p className="lead">Obavijest bez lokacije vide svi u tvrtki. Obavijest s lokacijom vide ljudi te lokacije te vlasnik i administrator.</p>
        {canManageEmployees(user.role) ? <NoticeForm locations={locations} /> : null}
        <div className="stack">
          {notices.map((notice) => (
            <article className="panel" key={notice.id}>
              <strong>{notice.title}</strong>
              <p>{notice.body}</p>
              <span className="tag">{notice.location?.name ?? "Cijela tvrtka"}{notice.createdBy ? ` · ${notice.createdBy.fullName}` : ""}</span>
            </article>
          ))}
        </div>
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("notices", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Obavijesti trebaju migraciju faze 3." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
