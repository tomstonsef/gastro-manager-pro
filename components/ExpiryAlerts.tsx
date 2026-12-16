import Link from "next/link";

export function ExpiryAlerts({
  alerts,
}: {
  alerts: {
    id: string;
    title: string;
    categoryLabel: string;
    expiresOn: string;
    daysRemaining: number;
    status: "soon" | "expired";
    employeeName: string | null;
    supplierName: string | null;
  }[];
}) {
  if (alerts.length === 0) return null;
  return (
    <section className="alert-list" aria-label="Upozorenja isteka">
      <h2>Upozorenja isteka (≤ 30 dana)</h2>
      {alerts.map((alert) => {
        const who = alert.employeeName ?? alert.supplierName ?? "Tvrtka";
        const when = alert.daysRemaining < 0 ? `isteklo prije ${Math.abs(alert.daysRemaining)} dana` : `za ${alert.daysRemaining} dana`;
        return (
          <article className={alert.status === "expired" ? "alert-item expired" : "alert-item"} key={alert.id}>
            <Link href={`/documents/${alert.id}`}>{alert.title}</Link>
            <span>
              {who} · {alert.categoryLabel} · rok {alert.expiresOn.split("-").reverse().join(".")} · {when}
            </span>
          </article>
        );
      })}
    </section>
  );
}
