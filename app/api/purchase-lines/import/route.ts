import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { importPurchaseLinesFile, importPurchaseLinesJson } from "@/lib/food-cost";
import { FOOD_COST_MAX_BYTES, FOOD_COST_UNAUTH, PURCHASE_LINE_IMPORT_FORBIDDEN } from "@/lib/food-cost-rules";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canManageSupplierSpending } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: FOOD_COST_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canManageSupplierSpending(actor.role)) {
      return NextResponse.json({ error: PURCHASE_LINE_IMPORT_FORBIDDEN }, { status: 403, headers: NO_STORE });
    }
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json({ error: "Odaberite Excel stavki primki." }, { status: 400, headers: NO_STORE });
      }
      if (file.size > FOOD_COST_MAX_BYTES) {
        return NextResponse.json({ error: "Datoteka je prevelika." }, { status: 413, headers: NO_STORE });
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      const result = await importPurchaseLinesFile(actor, { fileName: file.name, bytes });
      return NextResponse.json(result, { headers: NO_STORE });
    }
    const body = await request.json().catch(() => null);
    const result = await importPurchaseLinesJson(actor, body);
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("purchase-lines-import", error);
  }
}
