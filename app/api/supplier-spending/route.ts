import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { zagrebDay } from "@/lib/ops-rules";
import { isSameOrigin } from "@/lib/origin";
import { canManageSupplierSpending } from "@/lib/permissions";
import {
  clearSupplierSpendPeriod,
  createSupplierSpendEntry,
  loadSupplierSpending,
} from "@/lib/supplier-spending";
import {
  currentSpendPeriod,
  parseYearMonth,
  SUPPLIER_SPEND_FORBIDDEN,
  SUPPLIER_SPEND_UNAUTH,
  type SpendEntryInput,
} from "@/lib/supplier-spending-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function readPeriod(url: URL) {
  return parseYearMonth(url.searchParams.get("year"), url.searchParams.get("month"), currentSpendPeriod(zagrebDay(new Date())));
}

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: SUPPLIER_SPEND_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageSupplierSpending(actor.role)) {
      return NextResponse.json({ error: SUPPLIER_SPEND_FORBIDDEN }, { status: 403, headers: NO_STORE });
    }
    const url = new URL(request.url);
    const period = readPeriod(url);
    if (!period) return NextResponse.json({ error: "Godina ili mjesec nisu ispravni." }, { status: 400, headers: NO_STORE });
    const bundle = await loadSupplierSpending(actor, period, url.searchParams.get("search") ?? "");
    return NextResponse.json(bundle, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("supplier-spending", error);
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: SUPPLIER_SPEND_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageSupplierSpending(actor.role)) {
      return NextResponse.json({ error: SUPPLIER_SPEND_FORBIDDEN }, { status: 403, headers: NO_STORE });
    }
    const body = await request.json().catch(() => null) as (SpendEntryInput & { year?: number; month?: number }) | null;
    if (!body) return NextResponse.json({ error: "Unos nije ispravan." }, { status: 400, headers: NO_STORE });
    const created = await createSupplierSpendEntry(actor, body);
    return NextResponse.json({ entry: created }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return moduleFailure("supplier-spending", error);
  }
}

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: SUPPLIER_SPEND_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageSupplierSpending(actor.role)) {
      return NextResponse.json({ error: SUPPLIER_SPEND_FORBIDDEN }, { status: 403, headers: NO_STORE });
    }
    const url = new URL(request.url);
    const period = parseYearMonth(url.searchParams.get("year"), url.searchParams.get("month"), { year: 0, month: 0 });
    if (!period) return NextResponse.json({ error: "Godina ili mjesec nisu ispravni." }, { status: 400, headers: NO_STORE });
    const deleted = await clearSupplierSpendPeriod(actor, period);
    return NextResponse.json({ deleted }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("supplier-spending", error);
  }
}
