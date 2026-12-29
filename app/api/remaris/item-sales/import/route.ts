import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { importItemSalesFile, importItemSalesJson } from "@/lib/food-cost";
import { FOOD_COST_IMPORT_FORBIDDEN, FOOD_COST_MAX_BYTES, FOOD_COST_UNAUTH } from "@/lib/food-cost-rules";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canImportItemSales } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function truthy(value: unknown): boolean {
  return value === true || value === "true" || value === "1" || value === "on";
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: FOOD_COST_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canImportItemSales(actor.role)) {
      return NextResponse.json({ error: FOOD_COST_IMPORT_FORBIDDEN }, { status: 403, headers: NO_STORE });
    }
    const length = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(length) && length > FOOD_COST_MAX_BYTES) {
      return NextResponse.json({ error: "Tijelo zahtjeva je veće od 8 MB. Šaljite mjesečne datoteke." }, { status: 413, headers: NO_STORE });
    }
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json({ error: "Odaberite Remaris Excel izvještaj stavki računa." }, { status: 400, headers: NO_STORE });
      }
      if (file.size > FOOD_COST_MAX_BYTES) {
        return NextResponse.json({ error: "Datoteka je prevelika. Šaljite mjesečne datoteke." }, { status: 413, headers: NO_STORE });
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      const result = await importItemSalesFile(actor, {
        fileName: file.name,
        bytes,
        sourceRef: String(form.get("sourceRef") ?? "").trim() || file.name,
        replacePeriod: form.get("replacePeriod") === null ? true : truthy(form.get("replacePeriod")),
      });
      return NextResponse.json(result, { headers: NO_STORE });
    }
    const raw = await request.text();
    if (raw.length > FOOD_COST_MAX_BYTES) {
      return NextResponse.json({ error: "Tijelo zahtjeva je veće od 8 MB. Šaljite mjesečne datoteke." }, { status: 413, headers: NO_STORE });
    }
    let json: unknown = null;
    try {
      json = raw ? JSON.parse(raw) : null;
    } catch {
      return NextResponse.json({ error: "JSON nije ispravan." }, { status: 400, headers: NO_STORE });
    }
    const result = await importItemSalesJson(actor, json);
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("remaris-item-sales-import", error);
  }
}
