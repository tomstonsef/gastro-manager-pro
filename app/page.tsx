import { redirect } from "next/navigation";
import {
  Activity,
  CalendarDays,
  ClipboardList,
  CookingPot,
  LayoutDashboard,
  MapPin,
  Package,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import { LogoutButton } from "@/components/LogoutButton";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { initials, ROLE_LABELS } from "@/lib/roles";

export const dynamic = "force-dynamic";

const modules = [
  { icon: Users, title: "Zaposlenici", description: "Osoblje, PIN pristup i ovlasti" },
  { icon: CalendarDays, title: "Rasporedi", description: "Smjene, dostupnost i radni sati" },
  { icon: ClipboardList, title: "Dokumentacija", description: "Ugovori, potvrde i atesti" },
  { icon: Package, title: "Skladište", description: "Zalihe, inventure i normativi" },
  { icon: Wallet, title: "Financije", description: "Troškovi, prihodi i izvještaji" },
  { icon: CookingPot, title: "Operativa", description: "Dnevne procedure i kontrolne liste" },
];

export default async function Home() {
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");

    const [locationCount, employeeCount] = await Promise.all([
      prisma.location.count({ where: { companyId: user.companyId, isActive: true } }),
      prisma.user.count({
        where: { memberships: { some: { companyId: user.companyId, status: "ACTIVE" } } },
      }),
    ]);
    const weekday = new Intl.DateTimeFormat("hr-HR", { weekday: "long", timeZone: "Europe/Zagreb" })
      .format(new Date())
      .toLocaleUpperCase("hr-HR");

    return (
      <main className="shell">
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-mark">G</div>
            <div>
              <strong>GASTRO</strong>
              <span>MANAGER PRO</span>
            </div>
          </div>
          <div className="workspace-label">RADNI PROSTOR</div>
          <button className="nav-item active" type="button" aria-current="page">
            <LayoutDashboard size={18} /> Pregled poslovanja
          </button>
          <button className="nav-item" type="button" disabled>
            <Users size={18} /> Zaposlenici
          </button>
          <button className="nav-item" type="button" disabled>
            <CalendarDays size={18} /> Rasporedi
          </button>
          <button className="nav-item" type="button" disabled>
            <ClipboardList size={18} /> Dokumentacija
          </button>
          <button className="nav-item" type="button" disabled>
            <Package size={18} /> Skladište
          </button>
          <button className="nav-item" type="button" disabled>
            <Wallet size={18} /> Financije
          </button>
          <div className="sidebar-bottom">
            <button className="nav-item" type="button" disabled>
              <Settings size={18} /> Postavke
            </button>
            <LogoutButton />
            <div className="profile">
              <div className="avatar">{initials(user.fullName)}</div>
              <div>
                <strong>{user.fullName}</strong>
                <span>
                  {ROLE_LABELS[user.role]}
                  {user.locationName ? ` · ${user.locationName}` : ""}
                </span>
              </div>
            </div>
          </div>
        </aside>
        <section className="content">
          <header className="topbar">
            <div className="crumb">
              {user.companyName} <span>/</span> Pregled
            </div>
            <div className="top-actions">
              <span className="language">HR</span>
              <LogoutButton variant="text" />
              <div className="avatar small">{initials(user.fullName)}</div>
            </div>
          </header>
          <div className="page">
            <div className="welcome">
              <div>
                <div className="eyebrow">
                  {weekday} · {user.companyName.toLocaleUpperCase("hr-HR")}
                </div>
                <h1>Dobro došli, {user.fullName}.</h1>
                <p>Sve važno za vaše poslovanje, na jednom mjestu.</p>
              </div>
            </div>
            <div className="stats">
              <div className="stat">
                <span>LOKACIJE</span>
                <strong>{locationCount.toLocaleString("hr-HR")}</strong>
                <small>
                  <MapPin size={14} /> Aktivne lokacije ove tvrtke
                </small>
              </div>
              <div className="stat">
                <span>ZAPOSLENICI</span>
                <strong>{employeeCount.toLocaleString("hr-HR")}</strong>
                <small>
                  <Users size={14} /> Aktivna članstva
                </small>
              </div>
              <div className="stat">
                <span>AKTIVNE SMJENE</span>
                <strong>—</strong>
                <small>
                  <Activity size={14} /> Evidencija još nije aktivna
                </small>
              </div>
            </div>
            <div className="section-heading">
              <div>
                <h2>Moduli poslovanja</h2>
                <p>Centralno upravljanje svim dijelovima ugostiteljskog poslovanja.</p>
              </div>
              <span className="module-count">6 MODULA</span>
            </div>
            <div className="modules">
              {modules.map(({ icon: Icon, title, description }) => (
                <article className="module" key={title}>
                  <div className="module-top">
                    <div className="module-icon">
                      <Icon size={20} />
                    </div>
                    <span className="tag">U pripremi</span>
                  </div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                  <div className="module-footer">Modul još nije uključen</div>
                </article>
              ))}
            </div>
            <div className="notice">
              <div className="notice-icon">
                <ShieldCheck size={19} />
              </div>
              <div>
                <strong>Prijava i ovlasti rade na poslužitelju</strong>
                <p>
                  PIN, uloge i podaci ove tvrtke provjeravaju se na serveru. Rasporedi, dokumentacija, skladište,
                  financije i operativa još nisu uključeni — kartice iznad nisu stvarni moduli i ne prikazuju izmišljene
                  brojke.
                </p>
              </div>
            </div>
            <footer>
              GASTRO MANAGER PRO <span>VERZIJA 2.0 · FAZA 1</span>
            </footer>
          </div>
        </section>
      </main>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("home", error);
      return (
        <StatusCard
          eyebrow="BAZA PODATAKA"
          title="Baza nije dostupna."
          body="Pregled treba PostgreSQL. Provjerite DATABASE_URL i pokrenite migraciju prije korištenja."
        />
      );
    }
    if (isAuthSecretError(error)) {
      return (
        <StatusCard
          eyebrow="KONFIGURACIJA"
          title="AUTH_SECRET nije ispravan."
          body="Postavite nasumični AUTH_SECRET od najmanje 32 znaka u okruženju poslužitelja i ponovno deployajte."
        />
      );
    }
    throw error;
  }
}
