import { NextResponse } from "next/server";
import { writeAudit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";
import { getLeaveAttachment } from "@/lib/leave";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { downloadDocumentBytes, storageConfigured, STORAGE_MISSING_MESSAGE } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401, headers: NO_STORE });
    const { id } = await context.params;
    const row = await getLeaveAttachment(actor, id);
    if (!row) return NextResponse.json({ error: "Prilog nije pronađen." }, { status: 404, headers: NO_STORE });
    if (!storageConfigured()) return NextResponse.json({ error: STORAGE_MISSING_MESSAGE }, { status: 503, headers: NO_STORE });
    const bytes = await downloadDocumentBytes(row.storagePath!);
    await writeAudit(actor, "LEAVE_DOWNLOAD", "LeaveRequest", row.id, "Preuzet prilog zahtjeva za odsustvo.");
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": row.mimeType ?? "application/octet-stream",
        "Content-Disposition": `attachment; filename="${(row.fileName ?? "prilog").replaceAll("\"", "")}"`,
        "Cache-Control": "no-store, private",
      },
    });
  } catch (error) {
    return moduleFailure("leave-file", error);
  }
}
