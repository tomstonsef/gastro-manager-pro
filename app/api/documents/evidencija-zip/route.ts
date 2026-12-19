import { NextResponse } from "next/server";
import { writeAudit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";
import {
  buildZipArchive,
  canDownloadEvidencijaZip,
  EVIDENCIJA_ZIP_EMPTY_ERROR,
  EVIDENCIJA_ZIP_FORBIDDEN_ERROR,
  evidencijaZipDownloadName,
  evidencijaZipEntryNames,
  isEvidencijaWorkbook,
} from "@/lib/evidencija-zip";
import { listEvidencijaWorkbooks } from "@/lib/ops";
import { zagrebDay } from "@/lib/ops-rules";
import { downloadDocumentBytes, storageConfigured, STORAGE_MISSING_MESSAGE } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401, headers: NO_STORE });
  if (!canDownloadEvidencijaZip(actor.role)) {
    return NextResponse.json({ error: EVIDENCIJA_ZIP_FORBIDDEN_ERROR }, { status: 403, headers: NO_STORE });
  }

  const documents = (await listEvidencijaWorkbooks(actor)).filter(
    (document): document is typeof document & { storagePath: string } =>
      Boolean(document.storagePath) && isEvidencijaWorkbook(document),
  );
  if (documents.length === 0) {
    return NextResponse.json({ error: EVIDENCIJA_ZIP_EMPTY_ERROR }, { status: 404, headers: NO_STORE });
  }

  if (!storageConfigured()) return NextResponse.json({ error: STORAGE_MISSING_MESSAGE }, { status: 503, headers: NO_STORE });

  const names = evidencijaZipEntryNames(documents);
  const entries = [];
  for (const [index, document] of documents.entries()) {
    try {
      entries.push({
        name: names[index]!,
        data: await downloadDocumentBytes(document.storagePath),
      });
    } catch {
      return NextResponse.json({ error: "Datoteka nije dohvaćena iz arhive." }, { status: 502, headers: NO_STORE });
    }
  }

  const zip = buildZipArchive(entries);
  const fileName = evidencijaZipDownloadName(zagrebDay(new Date()));
  await writeAudit(actor, "DOCUMENT_DOWNLOAD", "Document", "evidencija-zip", "Preuzeta evidencija radnog vremena (ZIP).");
  return new NextResponse(new Uint8Array(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store, private",
    },
  });
}
