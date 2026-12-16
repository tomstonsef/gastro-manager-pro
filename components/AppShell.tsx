import type { ReactNode } from "react";
import Link from "next/link";
import { ClipboardList, Clock, LayoutDashboard, MapPin, Package, Settings, Users, Wallet } from "lucide-react";
import { LogoutButton } from "@/components/LogoutButton";
import type { CurrentUser } from "@/lib/auth";
import { canManageCompany, canManageEmployees } from "@/lib/permissions";
import { initials, ROLE_LABELS } from "@/lib/roles";

export function AppShell({
  user,
  active,
  crumb,
  wide = false,
  children,
}: {
  user: CurrentUser;
  active: "home" | "employees" | "locations" | "company" | "hours";
  wide?: boolean;
  crumb: string;
  children: ReactNode;
}) {
  const staff = canManageEmployees(user.role);
  const company = canManageCompany(user.role);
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
        <Link className={active === "home" ? "nav-item active" : "nav-item"} href="/" aria-current={active === "home" ? "page" : undefined}>
          <LayoutDashboard size={18} /> Pregled poslovanja
        </Link>
        {staff ? (
          <Link className={active === "employees" ? "nav-item active" : "nav-item"} href="/employees" aria-current={active === "employees" ? "page" : undefined}>
            <Users size={18} /> Zaposlenici
          </Link>
        ) : (
          <button className="nav-item" type="button" disabled>
            <Users size={18} /> Zaposlenici
          </button>
        )}
        <Link className={active === "locations" ? "nav-item active" : "nav-item"} href="/locations">
          <MapPin size={18} /> Lokacije
        </Link>
        <Link className={active === "hours" ? "nav-item active" : "nav-item"} href="/hours" aria-current={active === "hours" ? "page" : undefined}>
          <Clock size={18} /> Radni sati
        </Link>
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
          {company ? (
            <Link className={active === "company" ? "nav-item active" : "nav-item"} href="/company">
              <Settings size={18} /> Tvrtka
            </Link>
          ) : (
            <button className="nav-item" type="button" disabled>
              <Settings size={18} /> Tvrtka
            </button>
          )}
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
            {user.companyName} <span>/</span> {crumb}
          </div>
          <div className="top-actions">
            <span className="language">HR</span>
            <LogoutButton variant="text" />
            <div className="avatar small">{initials(user.fullName)}</div>
          </div>
        </header>
        <nav className="mobile-nav">
          <Link href="/">Pregled</Link>
          <Link href="/hours">Radni sati</Link>
          {staff ? <Link href="/employees">Zaposlenici</Link> : null}
          <Link href="/locations">Lokacije</Link>
          {company ? <Link href="/company">Tvrtka</Link> : null}
        </nav>
        <div className={wide ? "page page-wide" : "page"}>{children}</div>
      </section>
    </main>
  );
}
