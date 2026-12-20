import { NextResponse } from "next/server";
import { writeAudit } from "@/lib/audit";
import { authenticateSlinavacRequest } from "@/lib/slinavci-access";
import { getSlinavacByIdForWebhook, getSlinavacRecord, SlinavciError } from "@/lib/slinavci";
import { downloadDocumentBytes, storageConfigured, STORAGE_MISSING_MESSAGE } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, private" };

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: NO_STORE });
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await authenticateSlinavacRequest(request, true);
  if (auth.kind === "unauthenticated") return jsonError("Prijava je obavezna.", 401);
  if (auth.kind === "forbidden") return jsonError("Nemate ovlast za račune (izvan e-Računa).", 403);
  const { id } = await context.params;
  try {
    const receipt = auth.kind === "webhook" ? await getSlinavacByIdForWebhook(id) : await getSlinavacRecord(auth.user, id);
    if (!receipt) return jsonError("Račun nije pronađen.", 404);
    if (!storageConfigured()) return jsonError(STORAGE_MISSING_MESSAGE, 503);
    let bytes: Buffer;
    try {
      bytes = await downloadDocumentBytes(receipt.storageKey);
    } catch {
      return jsonError("Datoteka nije dohvaćena iz arhive.", 502);
    }
    if (auth.kind === "session") {
      await writeAudit(auth.user, "SLINAVAC_DOWNLOAD", "RetailReceipt", receipt.id, "Preuzet račun (izvan e-Računa).");
    }
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": receipt.mimeType,
        "Content-Disposition": `inline; filename="${receipt.fileName.replaceAll("\"", "")}"`,
        "Cache-Control": "no-store, private",
      },
    });
  } catch (error) {
    const message = error instanceof SlinavciError ? error.message : "Datoteka nije dohvaćena.";
    return jsonError(message, error instanceof SlinavciError ? error.status : 400);
  }
}
