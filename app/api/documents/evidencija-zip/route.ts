import { NextResponse } from "next/server";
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
import { DOCUMENT_BUCKET, storageClient, STORAGE_MISSING_MESSAGE } from "@/lib/storage";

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

  const client = storageClient();
  if (!client) return NextResponse.json({ error: STORAGE_MISSING_MESSAGE }, { status: 503, headers: NO_STORE });

  const names = evidencijaZipEntryNames(documents);
  const entries = [];
  for (const [index, document] of documents.entries()) {
    const downloaded = await client.storage.from(DOCUMENT_BUCKET).download(document.storagePath);
    if (downloaded.error || !downloaded.data) {
      return NextResponse.json({ error: "Datoteka nije dohvaćena iz arhive." }, { status: 502, headers: NO_STORE });
    }
    entries.push({
      name: names[index]!,
      data: Buffer.from(await downloaded.data.arrayBuffer()),
    });
  }

  const zip = buildZipArchive(entries);
  const fileName = evidencijaZipDownloadName(zagrebDay(new Date()));
  return new NextResponse(new Uint8Array(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store, private",
    },
  });
}
