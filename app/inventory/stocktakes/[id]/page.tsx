import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { finalizeStocktakeAction, saveCountsAction } from "@/app/inventory/actions";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { getStocktake } from "@/lib/inventory";
import { stocktakeDelta } from "@/lib/inventory-rules";
import { canManageInventory } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function StocktakePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const stocktake = await getStocktake(user, id);
    if (!stocktake) notFound();
    const open = stocktake.status === "DRAFT" && canManageInventory(user.role);
    return (
      <AppShell user={user} active="inventory" crumb="Inventura">
        <p className="lead"><Link href="/inventory/stocktakes">Natrag na inventure</Link></p>
        <h1 className="page-title">{stocktake.location.name}</h1>
        <p className="lead">{open ? "Unesite prebrojane količine. Zaključivanje usklađuje zalihu i piše korekcije." : "Inventura je zaključena."}</p>
        {error ? <div className="form-error">{error}</div> : null}
        <form action={saveCountsAction}>
          <input type="hidden" name="id" value={stocktake.id} />
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Artikl</th><th>Očekivano</th><th>Prebrojano</th><th>Razlika</th></tr></thead>
              <tbody>
                {stocktake.lines.map((line) => {
                  const expected = Number(line.expectedQuantity);
                  const counted = line.countedQuantity === null ? null : Number(line.countedQuantity);
                  return (
                    <tr key={line.id}>
                      <td>{line.item.name}<span>{line.item.unit}</span></td>
                      <td>{expected.toLocaleString("hr-HR")}</td>
                      <td>{open ? <input name={`count_${line.id}`} defaultValue={counted ?? ""} inputMode="decimal" required /> : counted?.toLocaleString("hr-HR") ?? "—"}</td>
                      <td>{counted === null ? "—" : stocktakeDelta(expected, counted).toLocaleString("hr-HR")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {open ? <button className="primary" type="submit">Spremi prebrojano</button> : null}
        </form>
        {open ? (
          <form action={finalizeStocktakeAction}>
            <input type="hidden" name="id" value={stocktake.id} />
            <button className="primary" type="submit">Zaključi i primijeni</button>
          </form>
        ) : null}
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("inventory/stocktake", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Inventura treba migraciju faze 4." />;
    }
    if (isAuthSecretError(error)) return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    throw error;
  }
}
