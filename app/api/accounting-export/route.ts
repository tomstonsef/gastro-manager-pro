import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { buildAccountingZip, defaultAccountingPeriod, previewAccountingExport } from "@/lib/accounting-export";
import {
  ACCOUNTING_FORBIDDEN_ERROR,
  ACCOUNTING_UNAUTH_ERROR,
  parseAccountingSections,
  parseYearMonth,
} from "@/lib/accounting-export-rules";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { canExportAccounting } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function readQuery(request: Request) {
  const url = new URL(request.url);
  const period = parseYearMonth(url.searchParams.get("year"), url.searchParams.get("month"), defaultAccountingPeriod());
  const locationId = url.searchParams.get("locationId") || undefined;
  const sections = parseAccountingSections({
    attendance: url.searchParams.get("attendance"),
    summary: url.searchParams.get("summary"),
    leave: url.searchParams.get("leave"),
    documents: url.searchParams.get("documents"),
  });
  return { url, period, locationId, sections };
}

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: ACCOUNTING_UNAUTH_ERROR }, { status: 401, headers: NO_STORE });
    if (!canExportAccounting(actor.role)) {
      return NextResponse.json({ error: ACCOUNTING_FORBIDDEN_ERROR }, { status: 403, headers: NO_STORE });
    }
    const { url, period, locationId, sections } = readQuery(request);
    if (!period) return NextResponse.json({ error: "Godina ili mjesec nisu ispravni." }, { status: 400, headers: NO_STORE });
    if (url.searchParams.get("preview") === "1") {
      const preview = await previewAccountingExport(actor, { ...period, locationId });
      return NextResponse.json({ preview }, { headers: NO_STORE });
    }
    const packed = await buildAccountingZip(actor, { ...period, locationId, sections });
    return new NextResponse(new Uint8Array(packed.zip), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${packed.fileName}"`,
        "Cache-Control": "no-store, private",
      },
    });
  } catch (error) {
    return moduleFailure("accounting-export", error);
  }
}
