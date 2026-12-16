import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { zagrebDay } from "@/lib/ops-rules";
import { loadWolt } from "@/lib/wolt";
import { woltFailure } from "@/lib/wolt-http";
import { resolvePeriod, woltCsv } from "@/lib/wolt-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    const url = new URL(request.url);
    const today = zagrebDay(new Date());
    const period = resolvePeriod({
      preset: url.searchParams.get("period"),
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
      today,
    });
    if (!period.ok) return NextResponse.json({ error: period.error }, { status: 400, headers: { "Cache-Control": "no-store" } });
    const bundle = await loadWolt(actor, {
      from: period.from,
      to: period.to,
      brandId: url.searchParams.get("brand") || undefined,
      locationId: url.searchParams.get("location") || undefined,
    });
    return new NextResponse(`\uFEFF${woltCsv(bundle.entries)}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="wolt-${period.from}-${period.to}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return woltFailure(error);
  }
}
