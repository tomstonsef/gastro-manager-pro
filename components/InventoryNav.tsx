import Link from "next/link";

const links = [
  ["/inventory", "Artikli"],
  ["/inventory/suppliers", "Dobavljači"],
  ["/inventory/movements", "Promet"],
  ["/inventory/stocktakes", "Inventure"],
  ["/inventura", "Inventura na mobitelu"],
] as const

export function InventoryNav({ current }: { current: string }) {
  return (
    <nav className="subnav">
      {links.map(([href, label]) => (
        <Link key={href} href={href} className={current === href ? "active" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
