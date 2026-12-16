import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isSameOrigin } from "@/lib/origin";
import { zagrebDay } from "@/lib/ops-rules";
import { createWoltEntry, loadWolt } from "@/lib/wolt";
import { NO_STORE, woltFailure } from "@/lib/wolt-http";
import { readEntryCreate, resolvePeriod } from "@/lib/wolt-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    const url = new URL(request.url);
    const today = zagrebDay(new Date());
    const period = resolvePeriod({
      preset: url.searchParams.get("period"),
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
      today,
    });
    if (!period.ok) return NextResponse.json({ error: period.error }, { status: 400, headers: NO_STORE });
    const bundle = await loadWolt(actor, {
      from: period.from,
      to: period.to,
      brandId: url.searchParams.get("brand") || undefined,
      locationId: url.searchParams.get("location") || undefined,
    });
    return NextResponse.json({ entries: bundle.entries, summary: bundle.summary, from: period.from, to: period.to }, { headers: NO_STORE });
  } catch (error) {
    return woltFailure(error);
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    const parsed = readEntryCreate(await request.json().catch(() => null));
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE });
    const id = await createWoltEntry(actor, parsed.value);
    return NextResponse.json({ id }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return woltFailure(error);
  }
}
