import Link from "next/link";
import { redirect } from "next/navigation";
import { saveSupplierAction } from "@/app/inventory/actions";
import { AppShell } from "@/components/AppShell";
import { InventoryNav } from "@/components/InventoryNav";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { listSuppliers } from "@/lib/inventory";
import { canManageInventory } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function SuppliersPage({ searchParams }: { searchParams: Promise<{ error?: string; edit?: string }> }) {
  const { error, edit } = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const suppliers = await listSuppliers(user);
    const writer = canManageInventory(user.role);
    const editing = writer ? suppliers.find((supplier) => supplier.id === edit) : undefined;
    return (
      <AppShell user={user} active="inventory" crumb="Dobavljači">
        <div className="eyebrow">SKLADIŠTE</div>
        <h1 className="page-title">Dobavljači</h1>
        <InventoryNav current="/inventory/suppliers" />
        {error ? <div className="form-error">{error}</div> : null}
        {suppliers.length === 0 ? <p className="empty-note">Još nema dobavljača.</p> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Naziv</th><th>OIB</th><th>Kontakt</th><th>Status</th></tr></thead>
              <tbody>
                {suppliers.map((supplier) => (
                  <tr key={supplier.id}>
                    <td>{writer ? <Link href={`/inventory/suppliers?edit=${supplier.id}`}>{supplier.name}</Link> : supplier.name}{supplier.notes ? <span>{supplier.notes}</span> : null}</td>
                    <td>{supplier.oib || "—"}</td>
                    <td>{[supplier.contactName, supplier.phone, supplier.email].filter(Boolean).join(" · ") || "—"}</td>
                    <td>{supplier.isActive ? "Aktivan" : "Neaktivan"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {writer ? (
          <form className="employee-form" action={saveSupplierAction}>
            <h2>{editing ? "Uredi dobavljača" : "Novi dobavljač"}</h2>
            {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
            <label>Naziv<input name="name" required minLength={2} maxLength={120} defaultValue={editing?.name ?? ""} /></label>
            <label>OIB <span className="optional">11 znamenki</span><input name="oib" inputMode="numeric" maxLength={11} defaultValue={editing?.oib ?? ""} /></label>
            <label>Kontakt osoba<input name="contactName" maxLength={100} defaultValue={editing?.contactName ?? ""} /></label>
            <label>Telefon<input name="phone" maxLength={30} defaultValue={editing?.phone ?? ""} /></label>
            <label>E-mail<input name="email" type="email" maxLength={200} defaultValue={editing?.email ?? ""} /></label>
            <label>Bilješka<textarea name="notes" maxLength={500} defaultValue={editing?.notes ?? ""} /></label>
            {editing ? <label className="check"><input type="checkbox" name="isActive" defaultChecked={editing.isActive} /> Aktivan</label> : null}
            <button className="primary setup-submit" type="submit">{editing ? "Spremi izmjene" : "Spremi dobavljača"}</button>
          </form>
        ) : null}
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("inventory/suppliers", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Dobavljači trebaju migraciju faze 4." />;
    }
    if (isAuthSecretError(error)) return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    throw error;
  }
}
