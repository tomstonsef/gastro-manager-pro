import Link from "next/link";
import { redirect } from "next/navigation";
import { movementAction } from "@/app/inventory/actions";
import { AppShell } from "@/components/AppShell";
import { InventoryNav } from "@/components/InventoryNav";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { listItems, listMovements, listSuppliers } from "@/lib/inventory";
import { MOVEMENT_KINDS, type MovementKindName } from "@/lib/inventory-rules";
import { canManageInventory } from "@/lib/permissions";

export const dynamic = "force-dynamic";

const labels: Record<MovementKindName, string> = { IN: "Ulaz", OUT: "Izlaz", WASTE: "Otpis", ADJUSTMENT: "Korekcija" };

export default async function MovementsPage({ searchParams }: { searchParams: Promise<{ kind?: string; error?: string }> }) {
  const query = await searchParams;
  const kind = MOVEMENT_KINDS.includes(query.kind as MovementKindName) ? query.kind as MovementKindName : undefined;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const [movements, items, suppliers] = await Promise.all([
      listMovements(user, { kind }),
      listItems(user, {}),
      listSuppliers(user),
    ]);
    return (
      <AppShell user={user} active="inventory" crumb="Promet">
        <div className="eyebrow">SKLADIŠTE</div>
        <h1 className="page-title">Promet skladišta</h1>
        <InventoryNav current="/inventory/movements" />
        {query.error ? <div className="form-error">{query.error}</div> : null}
        {canManageInventory(user.role) ? (
          <p className="lead"><Link href={`/api/inventory/export${kind ? `?kind=${kind}` : ""}`}>Izvoz CSV</Link></p>
        ) : null}
        <form className="inline-form" method="get">
          <select name="kind" defaultValue={kind ?? ""}>
            <option value="">Sve vrste</option>
            {MOVEMENT_KINDS.map((value) => <option key={value} value={value}>{labels[value]}</option>)}
          </select>
          <button className="primary" type="submit">Filtriraj</button>
        </form>
        {movements.length === 0 ? <p className="empty-note">Nema prometa.</p> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Vrijeme</th><th>Artikl</th><th>Vrsta</th><th>Količina</th><th>Referenca</th></tr></thead>
              <tbody>
                {movements.map((movement) => (
                  <tr key={movement.id}>
                    <td>{new Intl.DateTimeFormat("hr-HR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Zagreb" }).format(movement.createdAt)}</td>
                    <td>{movement.item.name}<span>{movement.location.name}{movement.supplier ? ` · ${movement.supplier.name}` : ""}</span></td>
                    <td>{labels[movement.kind]}</td>
                    <td>{Number(movement.quantity).toLocaleString("hr-HR")} {movement.item.unit}</td>
                    <td>{movement.reference || movement.note || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {canManageInventory(user.role) ? (
          <form className="employee-form" action={movementAction}>
            <h2>Novi promet</h2>
            <p className="lead">Ulaz povećava zalihu. Izlaz i otpis je smanjuju. Korekcija prima predznak, npr. -0,5 ili 2.</p>
            <label>Artikl
              <select name="itemId" required defaultValue={items[0]?.id ?? ""}>{items.filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{item.name} · {item.location.name}</option>)}</select>
            </label>
            <label>Vrsta
              <select name="kind" defaultValue="IN">{MOVEMENT_KINDS.map((value) => <option key={value} value={value}>{labels[value]}</option>)}</select>
            </label>
            <label>Količina<input name="quantity" required inputMode="decimal" /></label>
            <label>Dobavljač <span className="optional">za ulaz</span>
              <select name="supplierId" defaultValue=""><option value="">Nije odabran</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select>
            </label>
            <label>Jedinična cijena (EUR) <span className="optional">za ulaz</span><input name="price" inputMode="decimal" /></label>
            <label>Račun ili dokument<input name="reference" maxLength={80} /></label>
            <label>Bilješka<input name="note" maxLength={200} /></label>
            <button className="primary setup-submit" type="submit">Zabilježi promet</button>
          </form>
        ) : null}
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("inventory/movements", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Promet treba migraciju faze 4." />;
    }
    if (isAuthSecretError(error)) return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    throw error;
  }
}
