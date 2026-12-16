import Link from "next/link";
import { redirect } from "next/navigation";
import { HoursBoard } from "@/app/hours/HoursBoard";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError } from "@/lib/errors";
import { HoursError, loadHours } from "@/lib/hours";
import {
  addDays,
  enumerateDays,
  formatMonthTitle,
  formatRangeLabel,
  parseISODate,
  viewRange,
  zagrebToday,
  type HoursView,
} from "@/lib/hours-calendar";
import { canManageWorkHours } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function HoursPage({ searchParams }: { searchParams: Promise<{ view?: string; anchor?: string }> }) {
  const params = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const today = zagrebToday();
    const view: HoursView = params.view === "month" ? "month" : "biweekly";
    const anchor = params.anchor && parseISODate(params.anchor) ? params.anchor : today;
    const range = viewRange(view, anchor);
    const cursor = today >= range.from && today <= range.to ? today : range.from;
    const canManage = canManageWorkHours(user.role);
    const data = await loadHours(user, range.from, range.to);
    const label = view === "month" ? formatMonthTitle(range.from) : formatRangeLabel(range.from, range.to);
    const prevAnchor = view === "month" ? addDays(range.from, -1) : addDays(range.from, -14);
    const nextAnchor = view === "month" ? addDays(range.to, 1) : addDays(range.from, 14);

    return (
      <AppShell user={user} active="hours" crumb="Radni sati" wide>
        <div className="welcome">
          <div>
            <div className="eyebrow">RADNI SATI</div>
            <h1>Zajednička tablica evidencije</h1>
            <p>
              {view === "month"
                ? "Prikazani su svi dani odabranog mjeseca i zbroj sati po zaposleniku."
                : "Prikaz ide po dva tjedna, od ponedjeljka do nedjelje, da svaki dan ostane čitljiv."}
            </p>
          </div>
        </div>
        <div className="hours-toolbar">
          <div className="view-toggle" role="group" aria-label="Vrsta prikaza">
            <Link href={hoursHref("biweekly", cursor)} aria-current={view === "biweekly" ? "page" : undefined}>
              Dvotjedni prikaz
            </Link>
            <Link href={hoursHref("month", cursor)} aria-current={view === "month" ? "page" : undefined}>
              Mjesečni prikaz
            </Link>
          </div>
          <div className="hours-period">
            <strong>{label}</strong>
            <span>{view === "month" ? "Cijeli mjesec" : "14 dana"}</span>
          </div>
          <nav className="hours-nav" aria-label="Kretanje po razdoblju">
            <Link href={hoursHref(view, prevAnchor)}>{view === "month" ? "← Prethodni mjesec" : "← Prethodna 2 tjedna"}</Link>
            <Link className="is-today" href={hoursHref(view, today)}>
              Danas
            </Link>
            <Link href={hoursHref(view, nextAnchor)}>{view === "month" ? "Sljedeći mjesec →" : "Sljedeća 2 tjedna →"}</Link>
          </nav>
        </div>
        <ul className="hours-legend">
          <li>
            <span className="swatch weekend" /> Vikend
          </li>
          <li>
            <span className="swatch holiday" /> Blagdan
          </li>
          <li>
            <span className="swatch today" /> Danas
          </li>
          <li>GO godišnji</li>
          <li>BO bolovanje</li>
          <li>SD slobodan dan</li>
          <li>BL blagdan</li>
        </ul>
        <p className="hours-scope">
          {canManage
            ? "Kliknite ćeliju bilo kojeg zaposlenika da upišete, izmijenite ili obrišete taj dan."
            : "Kliknite dan u svom redu da upišete ili izmijenite svoje sate. Odobren zapis može mijenjati voditelj."}
        </p>
        <HoursBoard
          view={view}
          days={enumerateDays(range.from, range.to, today)}
          employees={data.employees}
          logs={data.logs}
          currentUserId={user.id}
          canManage={canManage}
          today={today}
          periodLabel={label}
        />
      </AppShell>
    );
  } catch (error) {
    if (error instanceof HoursError) {
      return <StatusCard eyebrow="RADNI SATI" title="Raspon nije ispravan." body={error.message} href="/" action="Natrag" />;
    }
    if (isMissingRelation(error)) {
      logDatabaseError("hours", error);
      return (
        <StatusCard
          eyebrow="BAZA PODATAKA"
          title="Evidencija sati još nije u bazi."
          body="Pokrenite migraciju 20261216230000_work_logs ili zalijepite prisma/manual/20261216230000_work_logs.sql u Supabase SQL Editor."
          href="/"
          action="Natrag"
        />
      );
    }
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("hours", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Radni sati trebaju PostgreSQL i pokrenutu migraciju evidencije." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}

function hoursHref(view: HoursView, anchor: string) {
  return `/hours?${new URLSearchParams({ view, anchor }).toString()}`;
}
