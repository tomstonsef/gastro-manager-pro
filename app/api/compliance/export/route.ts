import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { listCompliance } from "@/lib/compliance";
import { complianceWorkbook } from "@/lib/compliance-export";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { canManageCompliance } from "@/lib/permissions";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    if (!canManageCompliance(actor.role)) {
      return NextResponse.json({ error: "Nemate ovlast za izvoz registra rokova." }, { status: 403, headers: NO_STORE });
    }
    const locationId = new URL(request.url).searchParams.get("locationId") || undefined;
    const rows = await listCompliance(actor, locationId);
    const bytes = complianceWorkbook(actor.companyName, rows);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": XLSX_CONTENT_TYPE,
        "Content-Disposition": "attachment; filename=\"rokovi-atesti.xlsx\"",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return moduleFailure("compliance-export", error);
  }
}
