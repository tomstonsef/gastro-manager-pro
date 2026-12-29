import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canImportWoltFinance } from "@/lib/permissions";
import { importWoltFinance } from "@/lib/wolt-finance";
import {
  parseImportBody,
  WOLT_FINANCE_IMPORT_FORBIDDEN,
  WOLT_FINANCE_MAX_BYTES,
  WOLT_FINANCE_UNAUTH,
} from "@/lib/wolt-finance-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: WOLT_FINANCE_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canImportWoltFinance(actor.role)) {
      return NextResponse.json({ error: WOLT_FINANCE_IMPORT_FORBIDDEN }, { status: 403, headers: NO_STORE });
    }
    const length = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(length) && length > WOLT_FINANCE_MAX_BYTES) {
      return NextResponse.json({ error: "Tijelo zahtjeva je veće od 4 MB. Šaljite manje serije razdoblja." }, { status: 413, headers: NO_STORE });
    }
    const raw = await request.text();
    if (raw.length > WOLT_FINANCE_MAX_BYTES) {
      return NextResponse.json({ error: "Tijelo zahtjeva je veće od 4 MB. Šaljite manje serije razdoblja." }, { status: 413, headers: NO_STORE });
    }
    let json: unknown = null;
    try {
      json = raw ? JSON.parse(raw) : null;
    } catch {
      return NextResponse.json({ error: "JSON nije ispravan." }, { status: 400, headers: NO_STORE });
    }
    const parsed = parseImportBody(json);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE });
    const result = await importWoltFinance(actor, parsed);
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("wolt-finance-import", error);
  }
}
