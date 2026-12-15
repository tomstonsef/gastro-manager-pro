import Link from "next/link";

export function StatusCard({
  eyebrow,
  title,
  body,
  href,
  action,
}: {
  eyebrow: string;
  title: string;
  body: string;
  href?: string;
  action?: string;
}) {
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
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p className="setup-intro">{body}</p>
        {href && action ? (
          <Link className="primary setup-link" href={href}>
            {action}
          </Link>
        ) : null}
      </section>
    </main>
  );
}
