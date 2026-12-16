import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDocument } from "@/lib/ops";
import { DOCUMENT_BUCKET, storageClient, STORAGE_MISSING_MESSAGE } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401 });
  const { id } = await context.params;
  const document = await getDocument(actor, id);
  if (!document) return NextResponse.json({ error: "Dokument nije pronađen." }, { status: 404 });
  if (!document.storagePath || !document.mimeType || !document.fileName) {
    return NextResponse.json({ error: "Dokument nema datoteku. Zabilježen je samo rok." }, { status: 404 });
  }
  const client = storageClient();
  if (!client) return NextResponse.json({ error: STORAGE_MISSING_MESSAGE }, { status: 503 });
  const downloaded = await client.storage.from(DOCUMENT_BUCKET).download(document.storagePath);
  if (downloaded.error || !downloaded.data) {
    return NextResponse.json({ error: "Datoteka nije dohvaćena iz arhive." }, { status: 502 });
  }
  const bytes = Buffer.from(await downloaded.data.arrayBuffer());
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": document.mimeType,
      "Content-Disposition": `attachment; filename="${document.fileName.replaceAll("\"", "")}"`,
      "Cache-Control": "no-store",
    },
  });
}
