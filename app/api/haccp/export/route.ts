import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { haccpExportBundle } from "@/lib/haccp";
import { haccpPdf, haccpWorkbook } from "@/lib/haccp-export";
import { currentMonthRange } from "@/lib/haccp-rules";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { zagrebDay } from "@/lib/ops-rules";
import { canExportHaccp } from "@/lib/permissions";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    if (!canExportHaccp(actor.role)) {
      return NextResponse.json({ error: "Nemate ovlast za izvoz HACCP evidencije." }, { status: 403, headers: NO_STORE });
    }
    const url = new URL(request.url);
    const month = currentMonthRange(zagrebDay(new Date()));
    const from = url.searchParams.get("from") || month.from;
    const to = url.searchParams.get("to") || month.to;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      return NextResponse.json({ error: "Raspon datuma nije ispravan." }, { status: 400, headers: NO_STORE });
    }
    const bundle = await haccpExportBundle(actor, {
      locationId: url.searchParams.get("locationId") || undefined,
      from,
      to,
    });
    const format = url.searchParams.get("format") === "pdf" ? "pdf" : "xlsx";
    if (format === "pdf") {
      const bytes = await haccpPdf(bundle);
      return new NextResponse(new Uint8Array(bytes), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="haccp-${from}-${to}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    }
    const bytes = haccpWorkbook(bundle);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": XLSX_CONTENT_TYPE,
        "Content-Disposition": `attachment; filename="haccp-${from}-${to}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return moduleFailure("haccp-export", error);
  }
}
