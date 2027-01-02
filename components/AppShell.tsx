import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Bike, BookOpen, CalendarDays, ClipboardCheck, ClipboardList, FileArchive, LayoutDashboard, MapPin, Package, PackageCheck, Palmtree, Percent, Receipt, Settings, ShieldAlert, ShoppingCart, Tags, Trash2, TrendingUp, Truck, Users, Wallet, Wheat } from "lucide-react";
import { BrandLockup } from "@/components/ZapMark";
import { logoSrc } from "@/lib/brand";
import { LogoutButton } from "@/components/LogoutButton";
import type { CurrentUser } from "@/lib/auth";
import { canExportAccounting, canLogWaste, canManageCompany, canManageEmployees, canManageFinance, canManageFoodCost, canManagePhase2Ops, canManageSlinavci, canManageSupplierSpending, canManageWolt } from "@/lib/permissions";
import { initials, ROLE_LABELS } from "@/lib/roles";

export function AppShell({
  user,
  active,
  crumb,
  children,
}: {
  user: CurrentUser;
  active: "home" | "employees" | "locations" | "company" | "schedule" | "hours" | "leave" | "accounting" | "tasks" | "documents" | "notices" | "inventory" | "primke" | "slinavci" | "spending" | "finance" | "weekly" | "wolt" | "haccp" | "compliance" | "recipes" | "sales" | "foodcost" | "prices" | "forecast" | "roster" | "orders" | "waste" | "woltprofit" | "menu" | "allergens" | "eracun" | "clock";
  crumb: string;
  children: ReactNode;
}) {
  const staff = canManageEmployees(user.role);
  const company = canManageCompany(user.role);
  const wolt = canManageWolt(user.role);
  const accounting = canExportAccounting(user.role);
  const receipts = canManageSlinavci(user.role);
  const spending = canManageSupplierSpending(user.role);
  const weekly = canManageFinance(user.role);
  const food = canManageFoodCost(user.role);
  const ops = canManagePhase2Ops(user.role);
  const waste = canLogWaste(user.role);
  return (
    <main className="shell">
      <aside className="sidebar">
        <BrandLockup />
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
        <Link className={active === "schedule" ? "nav-item active" : "nav-item"} href="/schedule">
          <CalendarDays size={18} /> Rasporedi
        </Link>
        <Link className={active === "hours" ? "nav-item active" : "nav-item"} href="/hours">
          <ClipboardList size={18} /> Radni sati
        </Link>
        <Link className={active === "clock" ? "nav-item active" : "nav-item"} href="/clock">
          <ClipboardCheck size={18} /> Prijava smjene
        </Link>
        <Link className={active === "leave" ? "nav-item active" : "nav-item"} href="/leave" aria-current={active === "leave" ? "page" : undefined}>
          <Palmtree size={18} /> Godišnji i odsustva
        </Link>
        {accounting ? (
          <Link className={active === "accounting" ? "nav-item active" : "nav-item"} href="/accounting-export" aria-current={active === "accounting" ? "page" : undefined}>
            <FileArchive size={18} /> Paket za knjigovodstvo
          </Link>
        ) : null}
        <Link className={active === "tasks" ? "nav-item active" : "nav-item"} href="/tasks">
          <ClipboardList size={18} /> Zadaci
        </Link>
        <Link className={active === "documents" ? "nav-item active" : "nav-item"} href="/documents">
          <ClipboardList size={18} /> Dokumentacija
        </Link>
        <Link className={active === "notices" ? "nav-item active" : "nav-item"} href="/notices">
          <ClipboardList size={18} /> Obavijesti
        </Link>
        <Link className={active === "inventory" ? "nav-item active" : "nav-item"} href="/inventory">
          <Package size={18} /> Skladište
        </Link>
        <Link className={active === "primke" ? "nav-item active" : "nav-item"} href="/primke" aria-current={active === "primke" ? "page" : undefined}>
          <PackageCheck size={18} /> Primke
        </Link>
        {receipts ? (
          <Link className={active === "slinavci" ? "nav-item nav-item-wrap active" : "nav-item nav-item-wrap"} href="/primke?tab=slinavci" aria-current={active === "slinavci" ? "page" : undefined}>
            <Receipt size={18} /> Računi (izvan e-Računa)
          </Link>
        ) : null}
        {spending ? (
          <Link className={active === "spending" ? "nav-item nav-item-wrap active" : "nav-item nav-item-wrap"} href="/supplier-spending" aria-current={active === "spending" ? "page" : undefined}>
            <ShoppingCart size={18} /> Potrošnja dobavljača
          </Link>
        ) : null}
        {food ? (
          <>
            <Link className={active === "recipes" ? "nav-item active" : "nav-item"} href="/recipes" aria-current={active === "recipes" ? "page" : undefined}>
              <BookOpen size={18} /> Recepture
            </Link>
            <Link className={active === "sales" ? "nav-item nav-item-wrap active" : "nav-item nav-item-wrap"} href="/item-sales" aria-current={active === "sales" ? "page" : undefined}>
              <Tags size={18} /> Prodaja artikala
            </Link>
            <Link className={active === "foodcost" ? "nav-item active" : "nav-item"} href="/food-cost" aria-current={active === "foodcost" ? "page" : undefined}>
              <Percent size={18} /> Food cost
            </Link>
            <Link className={active === "prices" ? "nav-item nav-item-wrap active" : "nav-item nav-item-wrap"} href="/supplier-prices" aria-current={active === "prices" ? "page" : undefined}>
              <Tags size={18} /> Cijene dobavljača
            </Link>
            <Link className={active === "menu" ? "nav-item nav-item-wrap active" : "nav-item nav-item-wrap"} href="/menu-engineering" aria-current={active === "menu" ? "page" : undefined}>
              <Percent size={18} /> Menu engineering
            </Link>
            <Link className={active === "allergens" ? "nav-item active" : "nav-item"} href="/allergens" aria-current={active === "allergens" ? "page" : undefined}>
              <Wheat size={18} /> Alergeni
            </Link>
          </>
        ) : null}
        {ops ? (
          <>
            <Link className={active === "forecast" ? "nav-item active" : "nav-item"} href="/forecast" aria-current={active === "forecast" ? "page" : undefined}>
              <TrendingUp size={18} /> Prognoza prodaje
            </Link>
            <Link className={active === "roster" ? "nav-item nav-item-wrap active" : "nav-item nav-item-wrap"} href="/roster-plan" aria-current={active === "roster" ? "page" : undefined}>
              <CalendarDays size={18} /> Raspored i prognoza
            </Link>
            <Link className={active === "orders" ? "nav-item active" : "nav-item"} href="/orders" aria-current={active === "orders" ? "page" : undefined}>
              <Truck size={18} /> Narudžbe
            </Link>
          </>
        ) : null}
        {waste ? (
          <Link className={active === "waste" ? "nav-item active" : "nav-item"} href="/waste" aria-current={active === "waste" ? "page" : undefined}>
            <Trash2 size={18} /> Otpad
          </Link>
        ) : null}
        {spending ? (
          <Link className={active === "eracun" ? "nav-item nav-item-wrap active" : "nav-item nav-item-wrap"} href="/eracun" aria-current={active === "eracun" ? "page" : undefined}>
            <Receipt size={18} /> eRačun
          </Link>
        ) : null}
        {wolt ? (
          <Link className={active === "woltprofit" ? "nav-item nav-item-wrap active" : "nav-item nav-item-wrap"} href="/wolt/profit" aria-current={active === "woltprofit" ? "page" : undefined}>
            <Bike size={18} /> Wolt zarada
          </Link>
        ) : null}
        <Link className={active === "haccp" ? "nav-item active" : "nav-item"} href="/haccp" aria-current={active === "haccp" ? "page" : undefined}>
          <ClipboardCheck size={18} /> HACCP
        </Link>
        <Link className={active === "compliance" ? "nav-item active" : "nav-item"} href="/compliance" aria-current={active === "compliance" ? "page" : undefined}>
          <ShieldAlert size={18} /> Rokovi i atesti
        </Link>
        <Link className={active === "finance" ? "nav-item active" : "nav-item"} href="/finance">
          <Wallet size={18} /> Financije
        </Link>
        {weekly ? (
          <Link className={active === "weekly" ? "nav-item nav-item-wrap active" : "nav-item nav-item-wrap"} href="/weekly-result" aria-current={active === "weekly" ? "page" : undefined}>
            <TrendingUp size={18} /> Tjedni rezultat
          </Link>
        ) : null}
        {wolt ? (
          <Link className={active === "wolt" ? "nav-item active" : "nav-item"} href="/wolt">
            <Bike size={18} /> Wolt
          </Link>
        ) : null}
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
          <div className="profile" style={user.locationAccent ? { borderTopColor: user.locationAccent } : undefined}>
            {logoSrc(user.locationLogoKey) ? (
              <Image className="loc-logo small" src={logoSrc(user.locationLogoKey) ?? ""} alt="" width={36} height={36} />
            ) : (
              <div className="avatar">{initials(user.fullName)}</div>
            )}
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
            {logoSrc(user.locationLogoKey) ? (
              <Image className="loc-logo tiny" src={logoSrc(user.locationLogoKey) ?? ""} alt="" width={22} height={22} />
            ) : null}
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
          <Link href="/inventory">Skladište</Link>
          <Link href="/primke">Primke</Link>
          {receipts ? <Link href="/primke?tab=slinavci">Računi</Link> : null}
          {spending ? <Link href="/supplier-spending">Potrošnja</Link> : null}
          {food ? <Link href="/recipes">Recepture</Link> : null}
          {food ? <Link href="/item-sales">Artikli</Link> : null}
          {food ? <Link href="/food-cost">Food cost</Link> : null}
          {food ? <Link href="/supplier-prices">Cijene</Link> : null}
          {food ? <Link href="/menu-engineering">Menu</Link> : null}
          {food ? <Link href="/allergens">Alergeni</Link> : null}
          {ops ? <Link href="/forecast">Prognoza</Link> : null}
          {ops ? <Link href="/roster-plan">Plan rada</Link> : null}
          {ops ? <Link href="/orders">Narudžbe</Link> : null}
          {waste ? <Link href="/waste">Otpad</Link> : null}
          {spending ? <Link href="/eracun">eRačun</Link> : null}
          <Link href="/inventura">Inventura</Link>
          <Link href="/clock">Smjena</Link>
          {weekly ? <Link href="/weekly-alerts">Upozorenja</Link> : null}
          {wolt ? <Link href="/wolt/profit">Wolt zarada</Link> : null}
          <Link href="/haccp">HACCP</Link>
          <Link href="/compliance">Rokovi</Link>
          <Link href="/finance">Financije</Link>
          {weekly ? <Link href="/weekly-result">Tjedni rezultat</Link> : null}
          {wolt ? <Link href="/wolt">Wolt</Link> : null}
          {staff ? <Link href="/employees">Zaposlenici</Link> : null}
          <Link href="/schedule">Raspored</Link>
          <Link href="/hours">Sati</Link>
          <Link href="/leave">Odsustva</Link>
          {accounting ? <Link href="/accounting-export">Knjigovodstvo</Link> : null}
          <Link href="/tasks">Zadaci</Link>
          <Link href="/documents">Dokumenti</Link>
          <Link href="/notices">Obavijesti</Link>
        </nav>
        <div className="page">{children}</div>
      </section>
    </main>
  );
}
