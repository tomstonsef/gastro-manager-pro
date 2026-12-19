import { randomBytes } from "node:crypto";
import { PDFDocument } from "@cantoo/pdf-lib";
import { isValidOib } from "@/lib/oib";

export const EMPLOYEE_OIB_MISSING_MESSAGE =
  "Preuzimanje nije moguće jer vaš OIB nije upisan u profil. Javite se voditelju.";

export const EMPLOYEE_UNSUPPORTED_DOCUMENT_MESSAGE =
  "Ovaj tip datoteke zaposlenik ne može preuzeti. Javite se voditelju.";

const EMPLOYEE_PDF_PERMISSIONS = {
  printing: "highResolution" as const,
  modifying: false,
  copying: false,
  annotating: false,
  fillingForms: false,
  contentAccessibility: true,
  documentAssembly: false,
};

export type EmployeeDownloadKind = "pdf" | "jpeg" | "png" | "unsupported";

export function employeeDownloadKind(mimeType: string, fileName: string): EmployeeDownloadKind {
  const mime = mimeType.trim().toLowerCase();
  const name = fileName.trim().toLowerCase();
  if (mime === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (mime === "image/jpeg" || name.endsWith(".jpg") || name.endsWith(".jpeg")) return "jpeg";
  if (mime === "image/png" || name.endsWith(".png")) return "png";
  return "unsupported";
}

export function encryptedPdfFileName(fileName: string): string {
  const trimmed = fileName.trim() || "dokument";
  if (trimmed.toLowerCase().endsWith(".pdf")) return trimmed;
  return `${trimmed.replace(/\.[^.]+$/, "") || "dokument"}.pdf`;
}

function ownerPassword(): string {
  return randomBytes(24).toString("base64url");
}

async function encryptPdf(document: PDFDocument, oib: string): Promise<Uint8Array> {
  document.encrypt({
    userPassword: oib,
    ownerPassword: ownerPassword(),
    permissions: EMPLOYEE_PDF_PERMISSIONS,
  });
  return document.save();
}

async function pdfFromImage(bytes: Uint8Array, kind: "jpeg" | "png"): Promise<PDFDocument> {
  const document = await PDFDocument.create();
  const image = kind === "png" ? await document.embedPng(bytes) : await document.embedJpg(bytes);
  const page = document.addPage([image.width, image.height]);
  page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
  return document;
}

export async function encryptDocumentForEmployee(input: {
  bytes: Uint8Array;
  mimeType: string;
  fileName: string;
  oib: string;
}): Promise<{ bytes: Uint8Array; fileName: string; mimeType: "application/pdf" }> {
  if (!isValidOib(input.oib)) {
    throw new Error(EMPLOYEE_OIB_MISSING_MESSAGE);
  }
  const kind = employeeDownloadKind(input.mimeType, input.fileName);
  if (kind === "unsupported") {
    throw new Error(EMPLOYEE_UNSUPPORTED_DOCUMENT_MESSAGE);
  }
  const source =
    kind === "pdf" ? await PDFDocument.load(input.bytes) : await pdfFromImage(input.bytes, kind);
  const encrypted = await encryptPdf(source, input.oib);
  return {
    bytes: encrypted,
    fileName: encryptedPdfFileName(input.fileName),
    mimeType: "application/pdf",
  };
}
