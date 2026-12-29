import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Activity,
  Bike,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  FileArchive,
  MapPin,
  Palmtree,
  Package,
  PackageCheck,
  Receipt,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { pendingLeaveCount } from "@/lib/leave";
import { canExportAccounting, canManageEmployees, canManageFinance, canManageSlinavci, canManageSupplierSpending, canManageWolt } from "@/lib/permissions";
import { ExpiryAlerts } from "@/components/ExpiryAlerts";
import { OpsHomeAlerts } from "@/components/OpsHomeAlerts";
import { complianceDashboardAlerts } from "@/lib/compliance";
import { todayHaccpStatus } from "@/lib/haccp";
import { lowStockCount } from "@/lib/inventory";
import { expiringDocumentCount, listExpiryAlerts } from "@/lib/ops";
import { EXPIRY_WARNING_DAYS } from "@/lib/ops-rules";
import { membershipLocationWhere } from "@/lib/membership-locations";
import { prisma } from "@/lib/prisma";
import { woltHomeSummary } from "@/lib/wolt";
import { formatEur } from "@/lib/wolt-rules";

export const dynamic = "force-dynamic";

const modules = [
  { icon: Users, title: "Zaposlenici", description: "Osoblje, PIN pristup i ovlasti" },
  { icon: CalendarDays, title: "Rasporedi", description: "Smjene, dostupnost i radni sati" },
  { icon: ClipboardList, title: "Dokumentacija", description: "Ugovori, potvrde i atesti" },
  { icon: Package, title: "Skladište", description: "Zalihe, inventure i normativi" },
  { icon: PackageCheck, title: "Primke", description: "Zaprimanje robe uz odobrenje prije skladišta" },
  { icon: Receipt, title: "Računi (izvan e-Računa)", description: "Svi računi koji nisu e-Računi (papirnati, gotovinski, R1 i ostali računi)" },
  { icon: ShoppingCart, title: "Potrošnja dobavljača", description: "Mjesečne Remaris primke i konačni iznosi po dobavljaču" },
  { icon: Wallet, title: "Financije", description: "Troškovi, prihodi i izvještaji" },
  { icon: TrendingUp, title: "Tjedni rezultat", description: "Tjedna dobit i gubitak po tvrtki i objektu" },
  { icon: Bike, title: "Wolt", description: "Virtualni brendovi, promet i isplate" },
  { icon: ClipboardCheck, title: "HACCP", description: "Temperature, prijem robe i check-liste smjene" },
  { icon: ShieldAlert, title: "Rokovi i atesti", description: "Zakonski i tehnički rokovi lokala" },
  { icon: Palmtree, title: "Godišnji i odsustva", description: "Zahtjevi za GO, slobodne dane i bolovanja" },
  { icon: FileArchive, title: "Paket za knjigovodstvo", description: "Mjesečni ZIP za LIMANI d.o.o." },
];

export default async function Home() {
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");

    const locationWhere = user.managesAllLocations
      ? { companyId: user.companyId, isActive: true }
      : { companyId: user.companyId, isActive: true, id: { in: user.locationIds } };
    const employeeWhere = user.managesAllLocations
      ? { memberships: { some: { companyId: user.companyId, status: "ACTIVE" as const } } }
      : { memberships: { some: { companyId: user.companyId, status: "ACTIVE" as const, ...membershipLocationWhere(user.locationIds) } } };
    const showWolt = canManageWolt(user.role);
    const showAccounting = canExportAccounting(user.role);
    const showSpending = canManageSupplierSpending(user.role);
    const showWeekly = canManageFinance(user.role);
    const staffManager = canManageEmployees(user.role);
    const [locationCount, employeeCount, expiringDocuments, lowStock, expiryAlerts, wolt, deadlines, haccpToday, pendingLeave] = await Promise.all([
      prisma.location.count({ where: locationWhere }),
      prisma.user.count({ where: employeeWhere }),
      expiringDocumentCount(user),
      lowStockCount(user),
      listExpiryAlerts(user, EXPIRY_WARNING_DAYS),
      showWolt ? woltHomeSummary(user) : Promise.resolve({ ready: false as const }),
      complianceDashboardAlerts(user).catch(() => []),
      todayHaccpStatus(user).catch(() => []),
      staffManager ? pendingLeaveCount(user).catch(() => 0) : Promise.resolve(0),
    ]);
    const weekday = new Intl.DateTimeFormat("hr-HR", { weekday: "long", timeZone: "Europe/Zagreb" })
      .format(new Date())
      .toLocaleUpperCase("hr-HR");

    const staff = canManageEmployees(user.role);
    const receipts = canManageSlinavci(user.role);
    return (
      <AppShell user={user} active="home" crumb="Pregled">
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
            {showWolt ? (
            <section className="wolt-home" aria-label="Wolt ovaj mjesec">
              <div className="section-heading">
                <div>
                  <h2>Wolt</h2>
                  <p>{wolt.ready ? "Bruto, narudžbe i neto isplata za tekući mjesec." : "Modul je spreman. Brojke kreću kad se primijeni migracija."}</p>
                </div>
                <Link href="/wolt">Otvori Wolt</Link>
              </div>
              {wolt.ready ? (
                <div className="stats wolt-home-stats">
                  <div className="stat">
                    <span>UKUPAN BRUTO PROMET</span>
                    <strong>{formatEur(wolt.grossSales)}</strong>
                    <small>
                      <Bike size={14} /> {wolt.brands.toLocaleString("hr-HR")} aktivnih brendova
                    </small>
                  </div>
                  <div className="stat">
                    <span>BROJ NARUDŽBI</span>
                    <strong>{wolt.ordersCount.toLocaleString("hr-HR")}</strong>
                    <small>Zbroj unosa ovog mjeseca</small>
                  </div>
                  <div className="stat">
                    <span>NETO ZA ISPLATU</span>
                    <strong>{formatEur(wolt.netPayout)}</strong>
                    <small>Nakon provizije i troškova</small>
                  </div>
                </div>
              ) : (
                <p className="empty-note">Wolt tablice još nisu u bazi. Primijenite ručni SQL prije unosa. Lažni promet se ne prikazuje.</p>
              )}
            </section>
            ) : null}
            <div className="section-heading">
              <div>
                <h2>Moduli poslovanja</h2>
                <p>Centralno upravljanje svim dijelovima ugostiteljskog poslovanja.</p>
              </div>
              <span className="module-count">{modules.filter(({ title }) => (title !== "Računi (izvan e-Računa)" || receipts) && (title !== "Paket za knjigovodstvo" || showAccounting) && (title !== "Potrošnja dobavljača" || showSpending) && (title !== "Tjedni rezultat" || showWeekly)).length.toLocaleString("hr-HR")} MODULA</span>
            </div>
            <div className="modules">
              {modules.filter(({ title }) => (title !== "Računi (izvan e-Računa)" || receipts) && (title !== "Paket za knjigovodstvo" || showAccounting) && (title !== "Potrošnja dobavljača" || showSpending) && (title !== "Tjedni rezultat" || showWeekly)).map(({ icon: Icon, title, description }) => {
                const href = title === "Zaposlenici" ? (staff ? "/employees" : null) : title === "Rasporedi" ? "/schedule" : title === "Dokumentacija" ? "/documents" : title === "HACCP" ? "/haccp" : title === "Rokovi i atesti" ? "/compliance" : title === "Godišnji i odsustva" ? "/leave" : title === "Paket za knjigovodstvo" ? (showAccounting ? "/accounting-export" : null) : title === "Skladište" ? "/inventory" : title === "Primke" ? "/primke" : title === "Računi (izvan e-Računa)" ? "/primke?tab=slinavci" : title === "Potrošnja dobavljača" ? (showSpending ? "/supplier-spending" : null) : title === "Financije" ? "/finance" : title === "Tjedni rezultat" ? (showWeekly ? "/weekly-result" : null) : title === "Wolt" ? (showWolt ? "/wolt" : null) : null;
                const ready = Boolean(href);
                const body = (
                  <>
                    <div className="module-top">
                      <div className="module-icon">
                        <Icon size={20} />
                      </div>
                      <div className="module-tags">
                        <span className={ready ? "tag ready" : "tag"}>{ready ? "Aktivno" : "U pripremi"}</span>
                        {title === "Skladište" && lowStock > 0 ? <span className="tag warn">{lowStock} ispod min.</span> : null}
                      </div>
                    </div>
                    <h3>{title}</h3>
                    <p>{title === "Skladište" && lowStock > 0 ? `Ispod minimalne zalihe: ${lowStock}.` : description}</p>
                    <div className="module-footer">{ready ? "Otvori modul" : "Modul još nije uključen"}</div>
                  </>
                );
                return href ? (
                  <Link className="module" href={href} key={title}>
                    {body}
                  </Link>
                ) : (
                  <article className="module" key={title}>
                    {body}
                  </article>
                );
              })}
            </div>
            {staffManager ? (
              <section className="ops-home" aria-label="Zahtjevi za odsustvo">
                <article className="panel">
                  <strong>Godišnji i odsustva</strong>
                  <p>{pendingLeave > 0 ? `${pendingLeave} zahtjeva čeka odobrenje.` : "Nema zahtjeva na čekanju."}</p>
                  <Link href="/leave">{pendingLeave > 0 ? `Otvori red čekanja (${pendingLeave})` : "Otvori odsustva"}</Link>
                </article>
              </section>
            ) : null}
            <OpsHomeAlerts deadlines={deadlines} haccp={haccpToday} />
            <ExpiryAlerts alerts={expiryAlerts} />
            <div className="notice">
              <div className="notice-icon">
                <ShieldCheck size={19} />
              </div>
              <div>
                <strong>Prijava i ovlasti rade na poslužitelju</strong>
                <p>
                  Skladište, financije, Wolt, raspored, sati, zadaci, dokumenti i obavijesti rade unutar vaše tvrtke.
                  {lowStock > 0 ? ` Artikala ispod minimalne zalihe: ${lowStock}.` : ""}
                  {expiringDocuments > 0 ? ` Dokumenata kojima rok istječe ili je istekao: ${expiringDocuments}.` : ""}
                </p>
              </div>
            </div>
            <footer>
              ZAP MANAGER <span>VERZIJA 2.0 · FAZA 5</span>
            </footer>
      </AppShell>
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
