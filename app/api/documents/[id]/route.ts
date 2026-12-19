import { NextResponse } from "next/server";
import { writeAudit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";
import { canSetRestrictedDocuments } from "@/lib/document-access";
import {
  EMPLOYEE_OIB_MISSING_MESSAGE,
  EMPLOYEE_UNSUPPORTED_DOCUMENT_MESSAGE,
  employeeDownloadKind,
  encryptDocumentForEmployee,
} from "@/lib/document-crypto";
import { isSameOrigin } from "@/lib/origin";
import { getDocument, OpsError, updateDocumentRestriction } from "@/lib/ops";
import { isValidOib } from "@/lib/oib";
import { prisma } from "@/lib/prisma";
import { downloadDocumentBytes, storageConfigured, STORAGE_MISSING_MESSAGE } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401, headers: NO_STORE });
  const { id } = await context.params;
  const document = await getDocument(actor, id);
  if (!document) return NextResponse.json({ error: "Dokument nije pronađen." }, { status: 404, headers: NO_STORE });
  if (!document.storagePath || !document.mimeType || !document.fileName) {
    return NextResponse.json({ error: "Dokument nema datoteku. Zabilježen je samo rok." }, { status: 404, headers: NO_STORE });
  }
  if (!storageConfigured()) return NextResponse.json({ error: STORAGE_MISSING_MESSAGE }, { status: 503, headers: NO_STORE });
  let bytes: Buffer;
  try {
    bytes = await downloadDocumentBytes(document.storagePath);
  } catch {
    return NextResponse.json({ error: "Datoteka nije dohvaćena iz arhive." }, { status: 502, headers: NO_STORE });
  }
  if (actor.role === "EMPLOYEE") {
    const profile = await prisma.user.findUnique({ where: { id: actor.id }, select: { oib: true } });
    const oib = profile?.oib?.trim() ?? "";
    if (!isValidOib(oib)) {
      return NextResponse.json({ error: EMPLOYEE_OIB_MISSING_MESSAGE }, { status: 409, headers: NO_STORE });
    }
    if (employeeDownloadKind(document.mimeType, document.fileName) === "unsupported") {
      return NextResponse.json({ error: EMPLOYEE_UNSUPPORTED_DOCUMENT_MESSAGE }, { status: 415, headers: NO_STORE });
    }
    try {
      const encrypted = await encryptDocumentForEmployee({
        bytes,
        mimeType: document.mimeType,
        fileName: document.fileName,
        oib,
      });
      await writeAudit(actor, "DOCUMENT_DOWNLOAD", "Document", document.id, `Preuzet dokument „${document.title}”.`);
      return new NextResponse(Buffer.from(encrypted.bytes), {
        headers: {
          "Content-Type": encrypted.mimeType,
          "Content-Disposition": `attachment; filename="${encrypted.fileName.replaceAll("\"", "")}"`,
          "Cache-Control": "no-store, private",
        },
      });
    } catch {
      return NextResponse.json({ error: "Dokument nije moguće zaštititi lozinkom." }, { status: 500, headers: NO_STORE });
    }
  }
  await writeAudit(actor, "DOCUMENT_DOWNLOAD", "Document", document.id, `Preuzet dokument „${document.title}”.`);
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": document.mimeType,
      "Content-Disposition": `attachment; filename="${document.fileName.replaceAll("\"", "")}"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401, headers: NO_STORE });
  if (!canSetRestrictedDocuments(actor.role)) {
    return NextResponse.json({ error: "Nemate ovlast za ograničenje dokumenta." }, { status: 403, headers: NO_STORE });
  }
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || typeof (body as { restrictedToOwnerManager?: unknown }).restrictedToOwnerManager !== "boolean") {
    return NextResponse.json({ error: "Provjerite unesene podatke." }, { status: 400, headers: NO_STORE });
  }
  try {
    await updateDocumentRestriction(actor, id, (body as { restrictedToOwnerManager: boolean }).restrictedToOwnerManager);
    return NextResponse.json({ id, restrictedToOwnerManager: (body as { restrictedToOwnerManager: boolean }).restrictedToOwnerManager }, { headers: NO_STORE });
  } catch (error) {
    const message = error instanceof OpsError ? error.message : "Dokument nije spremljen.";
    const status = error instanceof OpsError && /ovlast/.test(error.message) ? 403 : error instanceof OpsError && /nije pronađen/.test(error.message) ? 404 : 400;
    return NextResponse.json({ error: message }, { status, headers: NO_STORE });
  }
}
