import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { zagrebDay } from "@/lib/ops-rules";
import { isSameOrigin } from "@/lib/origin";
import { canManageSupplierSpending } from "@/lib/permissions";
import { importSupplierSpending, importSupplierSpendingFile } from "@/lib/supplier-spending";
import {
  currentSpendPeriod,
  parseYearMonth,
  SUPPLIER_SPEND_FORBIDDEN,
  SUPPLIER_SPEND_MAX_BYTES,
  SUPPLIER_SPEND_UNAUTH,
  type SpendEntryInput,
} from "@/lib/supplier-spending-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function truthy(value: unknown): boolean {
  return value === true || value === "true" || value === "1" || value === "on";
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: SUPPLIER_SPEND_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageSupplierSpending(actor.role)) {
      return NextResponse.json({ error: SUPPLIER_SPEND_FORBIDDEN }, { status: 403, headers: NO_STORE });
    }
    const contentType = request.headers.get("content-type") ?? "";
    const fallback = currentSpendPeriod(zagrebDay(new Date()));
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const period = parseYearMonth(form.get("year"), form.get("month"), fallback);
      if (!period) return NextResponse.json({ error: "Godina ili mjesec nisu ispravni." }, { status: 400, headers: NO_STORE });
      const file = form.get("file");
      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json({ error: "Odaberite CSV ili Excel datoteku iz Remarisa." }, { status: 400, headers: NO_STORE });
      }
      if (file.size > SUPPLIER_SPEND_MAX_BYTES) {
        return NextResponse.json({ error: "Datoteka je prevelika." }, { status: 400, headers: NO_STORE });
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      const result = await importSupplierSpendingFile(actor, {
        year: period.year,
        month: period.month,
        replaceMonth: truthy(form.get("replaceMonth")),
        source: String(form.get("source") ?? "").trim() || undefined,
        fileName: file.name,
        bytes,
      });
      return NextResponse.json(result, { headers: NO_STORE });
    }
    const body = await request.json().catch(() => null) as {
      year?: number;
      month?: number;
      replaceMonth?: boolean;
      source?: string;
      entries?: SpendEntryInput[];
    } | null;
    if (!body || !Array.isArray(body.entries)) {
      return NextResponse.json({ error: "Uvoz treba godinu, mjesec i stavke." }, { status: 400, headers: NO_STORE });
    }
    const period = parseYearMonth(body.year, body.month, fallback);
    if (!period) return NextResponse.json({ error: "Godina ili mjesec nisu ispravni." }, { status: 400, headers: NO_STORE });
    const result = await importSupplierSpending(actor, {
      year: period.year,
      month: period.month,
      replaceMonth: Boolean(body.replaceMonth),
      source: body.source,
      defaultSource: "REMARIS_AUTO",
      entries: body.entries,
    });
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("supplier-spending-import", error);
  }
}
