import Link from "next/link";
import { redirect } from "next/navigation";
import { StatusCard } from "@/components/StatusCard";
import { LoginForm } from "./LoginForm";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { highestRole, ROLE_LABELS } from "@/lib/roles";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const { company: companySlug } = await searchParams;

  try {
    const current = await getCurrentUser();
    if (current) redirect("/");

    const companies = await prisma.company.findMany({
      select: { id: true, name: true, slug: true },
      orderBy: { name: "asc" },
    });
    if (companies.length === 0) redirect("/setup");

    const matched = companySlug ? companies.find((company) => company.slug === companySlug) : undefined;
    if (companySlug && !matched) {
      return (
        <StatusCard
          eyebrow="PRIJAVA"
          title="Tvrtka nije pronađena."
          body="Provjerite poveznicu ili odaberite tvrtku s popisa."
          href="/login"
          action="Natrag na popis"
        />
      );
    }
    const selected = matched ?? (companies.length === 1 ? companies[0] : null);

    if (!selected) {
      return (
        <main className="setup-shell">
          <section className="setup-card">
            <div className="brand">
              <div className="brand-mark">G</div>
              <div>
                <strong>GASTRO</strong>
                <span>MANAGER PRO</span>
              </div>
            </div>
            <div className="eyebrow">PRIJAVA</div>
            <h1>Odaberite tvrtku.</h1>
            <p className="setup-intro">Prijava je odvojena po tvrtki. PIN jedne tvrtke ne otvara drugu.</p>
            <div className="company-list">
              {companies.map((company) => (
                <Link key={company.id} href={`/login?company=${company.slug}`}>
                  {company.name}
                </Link>
              ))}
            </div>
          </section>
        </main>
      );
    }

    const users = await prisma.user.findMany({
      where: { memberships: { some: { companyId: selected.id, status: "ACTIVE" } } },
      select: {
        id: true,
        fullName: true,
        memberships: { where: { companyId: selected.id, status: "ACTIVE" }, select: { role: true } },
      },
      orderBy: { fullName: "asc" },
    });

    const employees = users.map((user) => {
      const role = highestRole(user.memberships.map((membership) => membership.role));
      return { id: user.id, fullName: user.fullName, roleLabel: ROLE_LABELS[role] };
    });

    return (
      <main className="setup-shell">
        <section className="setup-card">
          <div className="brand">
            <div className="brand-mark">G</div>
            <div>
              <strong>GASTRO</strong>
              <span>MANAGER PRO</span>
            </div>
          </div>
          <div className="eyebrow">PRIJAVA · {selected.name.toLocaleUpperCase("hr-HR")}</div>
          <h1>Unesite svoj PIN.</h1>
          <p className="setup-intro">
            Odaberite svoje ime i upišite osobni PIN. Nakon pet pogrešnih pokušaja prijava se zaključava na 15 minuta.
          </p>
          {employees.length === 0 ? (
            <p className="setup-intro">Nema aktivnih korisnika za ovu tvrtku.</p>
          ) : (
            <LoginForm employees={employees} />
          )}
          <div className="setup-foot">GASTRO MANAGER PRO · PIN PRIJAVA</div>
        </section>
      </main>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("login", error);
      return (
        <StatusCard
          eyebrow="BAZA PODATAKA"
          title="Baza nije dostupna."
          body="Prijava treba PostgreSQL. Provjerite DATABASE_URL i migraciju. Lozinka se ne sprema u kod."
        />
      );
    }
    if (isAuthSecretError(error)) {
      return (
        <StatusCard
          eyebrow="KONFIGURACIJA"
          title="AUTH_SECRET nije ispravan."
          body="Na Vercelu postavite nasumični AUTH_SECRET od najmanje 32 znaka za Production, Preview i Development, zatim ponovno deployajte."
        />
      );
    }
    throw error;
  }
}
