import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canManageCompany } from "@/lib/permissions";
import { importRemarisDailySales } from "@/lib/weekly-result";
import {
  REMARIS_SALES_IMPORT_FORBIDDEN,
  REMARIS_SALES_MAX_BYTES,
  WEEKLY_RESULT_UNAUTH,
} from "@/lib/weekly-result-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: WEEKLY_RESULT_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageCompany(actor.role)) {
      return NextResponse.json({ error: REMARIS_SALES_IMPORT_FORBIDDEN }, { status: 403, headers: NO_STORE });
    }
    const length = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(length) && length > REMARIS_SALES_MAX_BYTES) {
      return NextResponse.json({ error: "Tijelo zahtjeva je veće od 4 MB. Šaljite manje serije." }, { status: 413, headers: NO_STORE });
    }
    const raw = await request.text();
    if (raw.length > REMARIS_SALES_MAX_BYTES) {
      return NextResponse.json({ error: "Tijelo zahtjeva je veće od 4 MB. Šaljite manje serije." }, { status: 413, headers: NO_STORE });
    }
    let json: unknown = null;
    try {
      json = raw ? JSON.parse(raw) : null;
    } catch {
      return NextResponse.json({ error: "JSON nije ispravan." }, { status: 400, headers: NO_STORE });
    }
    const result = await importRemarisDailySales(actor, json);
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("remaris-daily-sales-import", error);
  }
}
