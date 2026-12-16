import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { financeBundle, FinanceError } from "@/lib/finance";
import { FINANCE_CATEGORY_LABELS } from "@/lib/finance-rules";
import { centsToEuros } from "@/lib/money";
import { zagrebDay } from "@/lib/ops-rules";
import { canManageFinance } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401 });
  if (!canManageFinance(actor.role)) return NextResponse.json({ error: "Nemate ovlast za financije." }, { status: 403 });
  const month = new URL(request.url).searchParams.get("month") || zagrebDay(new Date()).slice(0, 7);
  try {
    const { entries } = await financeBundle(actor, { month });
    const lines = ["datum,dospijece,vrsta,kategorija,iznos_eur,status,racun,dobavljac,naslov"];
    for (const row of entries) {
      lines.push([
        row.occurredIso,
        row.dueIso ?? "",
        row.kind === "INCOME" ? "Prihod" : "Trošak",
        FINANCE_CATEGORY_LABELS[row.category] ?? row.category,
        centsToEuros(row.amountCents),
        row.paymentStatus === "PAID" ? "Plaćeno" : row.overdue ? "Dospjelo" : "Neplaćeno",
        row.invoiceNumber ?? "",
        row.supplier?.name ?? "",
        row.title,
      ].map((value) => `"${value.replaceAll("\"", "\"\"")}"`).join(","));
    }
    return new NextResponse(`\uFEFF${lines.join("\n")}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="financije-${month}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message = error instanceof FinanceError ? error.message : "Izvoz nije uspio.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
