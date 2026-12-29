import Link from "next/link";
import { redirect } from "next/navigation";
import { saveItemAction } from "@/app/inventory/actions";
import { AppShell } from "@/components/AppShell";
import { InventoryNav } from "@/components/InventoryNav";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { listCategories, listItems, listSuppliers } from "@/lib/inventory";
import { REMARIS_GROUPS, UNITS } from "@/lib/inventory-rules";
import { centsToEuros } from "@/lib/money";
import { locationsFor } from "@/lib/ops";
import { canManageInventory } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ q?: string; category?: string; low?: string; error?: string; edit?: string }> }) {
  const query = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const [items, categories, locations, suppliers] = await Promise.all([
      listItems(user, { q: query.q, category: query.category, low: query.low === "1" }),
      listCategories(user),
      locationsFor(user),
      listSuppliers(user),
    ]);
    const writer = canManageInventory(user.role);
    const editing = writer ? items.find((item) => item.id === query.edit) : undefined;
    return (
      <AppShell user={user} active="inventory" crumb="Skladište">
        <div className="eyebrow">SKLADIŠTE</div>
        <h1 className="page-title">Artikli i zalihe</h1>
        <InventoryNav current="/inventory" />
        {query.error ? <div className="form-error">{query.error}</div> : null}
        <form className="inline-form" method="get">
          <input name="q" defaultValue={query.q ?? ""} placeholder="Naziv ili šifra" />
          <select name="category" defaultValue={query.category ?? ""}>
            <option value="">Sve kategorije</option>
            {REMARIS_GROUPS.map((category) => <option key={category}>{category}</option>)}
            {categories.filter((category) => !REMARIS_GROUPS.includes(category as (typeof REMARIS_GROUPS)[number])).map((category) => <option key={category}>{category}</option>)}
          </select>
          <label className="check"><input type="checkbox" name="low" value="1" defaultChecked={query.low === "1"} /> Ispod minimuma</label>
          <button className="primary" type="submit">Filtriraj</button>
        </form>
        {items.length === 0 ? <p className="empty-note">Nema artikala za ovaj prikaz.</p> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Artikl</th><th>Kategorija</th><th>Lokacija</th><th>Količina</th><th>Minimum</th><th>Cijena</th></tr></thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className={item.low ? "low-row" : undefined}>
                    <td>{writer ? <Link href={`/inventory?edit=${item.id}`}>{item.name}</Link> : item.name}{item.sku ? <span>{item.sku}</span> : null}</td>
                    <td>{item.category}</td>
                    <td>{item.location.name}</td>
                    <td>{item.quantityNumber.toLocaleString("hr-HR")} {item.unit}{item.low ? " · malo" : ""}{item.isActive ? "" : " · neaktivan"}</td>
                    <td>{item.minNumber.toLocaleString("hr-HR")}</td>
                    <td>{item.lastUnitPriceCents === null ? "—" : `${centsToEuros(item.lastUnitPriceCents)} EUR`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {writer ? (
          <form className="employee-form" action={saveItemAction}>
            <h2>{editing ? "Uredi artikl" : "Novi artikl"}</h2>
            {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
            <label>Naziv<input name="name" required minLength={2} maxLength={120} defaultValue={editing?.name ?? ""} /></label>
            <label>Šifra <span className="optional">neobavezno</span><input name="sku" maxLength={40} defaultValue={editing?.sku ?? ""} /></label>
            <label>Kategorija
              <input name="category" list="remaris-groups" required minLength={2} maxLength={80} defaultValue={editing?.category ?? ""} />
              <datalist id="remaris-groups">{REMARIS_GROUPS.map((category) => <option key={category} value={category} />)}</datalist>
            </label>
            <label>Jedinica
              <select name="unit" defaultValue={editing?.unit ?? "kg"}>{UNITS.map((unit) => <option key={unit}>{unit}</option>)}</select>
            </label>
            <label>Minimalna zaliha<input name="minQuantity" defaultValue={editing ? String(editing.minNumber) : "0"} inputMode="decimal" /></label>
            <label>Par zaliha <span className="optional">neobavezno, cilj narudžbe</span><input name="parQuantity" defaultValue={editing?.parNumber ? String(editing.parNumber) : ""} inputMode="decimal" /></label>
            <label>Zadnja nabavna cijena (EUR) <span className="optional">neobavezno</span><input name="price" inputMode="decimal" defaultValue={editing ? centsToEuros(editing.lastUnitPriceCents) : ""} /></label>
            <label>Lokacija
              <select name="locationId" required defaultValue={editing?.locationId ?? locations[0]?.id ?? ""}>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
            </label>
            <label>Zadani dobavljač
              <select name="supplierId" defaultValue={editing?.supplierId ?? ""}><option value="">Nije odabran</option>{suppliers.filter((supplier) => supplier.isActive || supplier.id === editing?.supplierId).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select>
            </label>
            {editing ? <label className="check"><input type="checkbox" name="isActive" defaultChecked={editing.isActive} /> Aktivan</label> : null}
            <button className="primary setup-submit" type="submit">{editing ? "Spremi izmjene" : "Spremi artikl"}</button>
          </form>
        ) : <p className="empty-note">Pregled je dostupan. Unos i izmjene rade vlasnik, administrator i voditelj.</p>}
        <p className="lead"><Link href="/inventory/movements">Zabilježi ulaz, izlaz, otpis ili korekciju</Link></p>
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("inventory", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Skladište treba migraciju faze 4." />;
    }
    if (isAuthSecretError(error)) return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    throw error;
  }
}
