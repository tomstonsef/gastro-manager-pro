import Link from "next/link";
import { BrandLockup } from "@/components/ZapMark";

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
        <BrandLockup />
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
