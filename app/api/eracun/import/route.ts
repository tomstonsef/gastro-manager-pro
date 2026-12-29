import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { importEInvoiceXml } from "@/lib/phase3";
import { ERACUN_MAX_BYTES, PHASE3_UNAUTH } from "@/lib/phase3-rules";
import { canImportEInvoice } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: PHASE3_UNAUTH }, { status: 401, headers: NO_STORE });
    if (!canImportEInvoice(actor.role)) {
      return NextResponse.json({ error: "Uvoz eRačuna rade vlasnik, administrator i voditelj." }, { status: 403, headers: NO_STORE });
    }
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json({ error: "Odaberite XML eRačuna." }, { status: 400, headers: NO_STORE });
      }
      if (file.size > ERACUN_MAX_BYTES) {
        return NextResponse.json({ error: "Datoteka je prevelika." }, { status: 413, headers: NO_STORE });
      }
      const xml = Buffer.from(await file.arrayBuffer()).toString("utf8");
      const result = await importEInvoiceXml(actor, { fileName: file.name, xml });
      return NextResponse.json(result, { headers: NO_STORE });
    }
    const body = await request.json().catch(() => null);
    const xml = body && typeof body === "object" && "xml" in body ? String((body as { xml: unknown }).xml ?? "") : "";
    if (!xml) return NextResponse.json({ error: "Pošaljite XML eRačuna." }, { status: 400, headers: NO_STORE });
    const result = await importEInvoiceXml(actor, { fileName: "invoice.xml", xml });
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("eracun-import", error);
  }
}
