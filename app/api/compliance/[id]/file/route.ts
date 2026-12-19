import { NextResponse } from "next/server";
import { writeAudit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";
import { getCompliance } from "@/lib/compliance";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { canManageCompliance } from "@/lib/permissions";
import { downloadDocumentBytes, storageConfigured, STORAGE_MISSING_MESSAGE } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    if (!canManageCompliance(actor.role)) {
      return NextResponse.json({ error: "Nemate ovlast za preuzimanje atesta." }, { status: 403, headers: NO_STORE });
    }
    const { id } = await context.params;
    const row = await getCompliance(actor, id);
    if (!row) return NextResponse.json({ error: "Zapis nije pronađen." }, { status: 404, headers: NO_STORE });
    if (!row.storagePath || !row.mimeType || !row.fileName) {
      return NextResponse.json({ error: "Atest nema priloženu datoteku." }, { status: 404, headers: NO_STORE });
    }
    if (!storageConfigured()) return NextResponse.json({ error: STORAGE_MISSING_MESSAGE }, { status: 503, headers: NO_STORE });
    const bytes = await downloadDocumentBytes(row.storagePath);
    await writeAudit(actor, "COMPLIANCE_DOWNLOAD", "ComplianceRecord", row.id, `Preuzet atest „${row.title}”.`);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": row.mimeType,
        "Content-Disposition": `attachment; filename="${row.fileName.replaceAll("\"", "")}"`,
        "Cache-Control": "no-store, private",
      },
    });
  } catch (error) {
    return moduleFailure("compliance-file", error);
  }
}
