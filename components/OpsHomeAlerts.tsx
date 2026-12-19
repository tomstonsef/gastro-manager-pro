import Link from "next/link";
import { COMPLIANCE_STATUS_LABELS, type ComplianceStatus } from "@/lib/compliance-rules";

export function OpsHomeAlerts({
  deadlines,
  haccp,
}: {
  deadlines: {
    id: string;
    title: string;
    status: ComplianceStatus;
    location: { name: string };
    expiresAt: Date;
    daysRemaining: number | null;
  }[];
  haccp: {
    locationId: string;
    locationName: string;
    morningLogged: boolean;
    eveningLogged: boolean;
    openingDone: boolean;
    closingDone: boolean;
    outOfRange: number;
    equipment: number;
  }[];
}) {
  if (deadlines.length === 0 && haccp.length === 0) return null;
  return (
    <section className="ops-home" aria-label="HACCP i zakonski rokovi">
      <div className="section-heading">
        <div>
          <h2>HACCP i rokovi</h2>
          <p>Današnji dnevnik smjene i atesti koji ističu ili su istekli.</p>
        </div>
      </div>
      <div className="ops-home-grid">
        <article className="panel">
          <strong>Rokovi i atesti</strong>
          {deadlines.length === 0 ? <p className="empty-note">Nema isteklih ni skorašnjih rokova.</p> : (
            <ul className="ops-home-list">
              {deadlines.map((row) => (
                <li key={row.id}>
                  <Link href="/compliance">{row.title}</Link>
                  <span>{row.location.name} · {COMPLIANCE_STATUS_LABELS[row.status]}{row.daysRemaining !== null ? ` · ${row.daysRemaining} d` : ""}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/compliance">Otvori rokove</Link>
        </article>
        <article className="panel">
          <strong>Današnji HACCP</strong>
          {haccp.length === 0 ? <p className="empty-note">Nema lokacija za HACCP pregled.</p> : (
            <ul className="ops-home-list">
              {haccp.map((row) => (
                <li key={row.locationId}>
                  <Link href={`/haccp?locationId=${row.locationId}`}>{row.locationName}</Link>
                  <span>
                    Jutro {row.morningLogged ? "upisano" : "nedostaje"} · večer {row.eveningLogged ? "upisano" : "nedostaje"} · otvaranje {row.openingDone ? "da" : "ne"} · zatvaranje {row.closingDone ? "da" : "ne"}
                    {row.outOfRange > 0 ? ` · ${row.outOfRange} izvan raspona` : ""}
                    {row.equipment === 0 ? " · nema uređaja" : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/haccp">Otvori HACCP</Link>
        </article>
      </div>
    </section>
  );
}
