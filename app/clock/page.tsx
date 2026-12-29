import Link from "next/link";
import { redirect } from "next/navigation";
import { ClockForm } from "@/app/hours/HoursForms";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { locationsFor, openClock } from "@/lib/ops";
import { zagrebTime } from "@/lib/ops-rules";
import { canManageEmployees } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function ClockAidPage() {
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const [clock, locations] = await Promise.all([openClock(user), locationsFor(user)]);
    const manager = canManageEmployees(user.role);
    const recent = manager
      ? await prisma.auditLog.findMany({
          where: { companyId: user.companyId, entityType: "TimeEntry", action: { in: ["CLOCK_IN", "CLOCK_OUT", "TIME_ENTRY_UPDATE", "TIME_ENTRY_DELETE"] } },
          orderBy: { createdAt: "desc" },
          take: 20,
        })
      : [];
    return (
      <AppShell user={user} active="hours" crumb="Prijava smjene">
        <div className="eyebrow">PRAVILNIK NN 55/24</div>
        <h1 className="page-title">Pomoćna prijava dolaska i odlaska</h1>
        <p className="lead">
          Ovo je dobrovoljna pomoć evidenciji radnog vremena. Nema biometrije i nema praćenja lokacije uređaja.
          Bilježi se samo prijavljeni korisnik, radno mjesto iz rasporeda lokacija i vrijeme.
          Voditelj može ispraviti zapis na <Link href="/hours">Radni sati</Link>; izmjena ostaje u revizijskom tragu.
        </p>
        {clock ? <p className="form-ok">Dolazak je otvoren od {zagrebTime(clock.startedAt)} ({clock.location.name}).</p> : null}
        <ClockForm locations={locations} open={Boolean(clock)} />
        {manager ? (
          <section className="history">
            <h2>Revizijski trag</h2>
            {recent.length === 0 ? <p className="empty-note">Još nema zapisa prijave.</p> : (
              <ul>
                {recent.map((row) => (
                  <li key={row.id}>
                    <strong>{row.action}</strong>
                    <span>{row.summary}</span>
                    <time>{row.createdAt.toISOString()}</time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("clock", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Prijava smjene treba evidenciju sati." />;
    }
    if (isAuthSecretError(error)) return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    throw error;
  }
}
