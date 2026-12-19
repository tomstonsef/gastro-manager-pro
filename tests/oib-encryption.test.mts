import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "@cantoo/pdf-lib";
import {
  EMPLOYEE_OIB_MISSING_MESSAGE,
  employeeDownloadKind,
  encryptDocumentForEmployee,
  encryptedPdfFileName,
} from "../lib/document-crypto.ts";
import { isOptionalOib, isValidOib, oibCheckDigit } from "../lib/oib.ts";
import { employeeSchema } from "../lib/employee-input.ts";

const VALID_OIB = `1234567890${oibCheckDigit("1234567890")}`;
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const JPEG_1X1 = Buffer.from(
  "/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYwLjMxLjEwMgD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABMAAEBAAAAAAAAAAAAAAAAAAAABgEBAQAAAAAAAAAAAAAAAAAABgcQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAAIAAgDASIAAhEAAxEA/9oADAMBAAIRAxEAPwCLAFF/f//Z",
  "base64",
);

async function samplePdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.addPage([200, 200]).drawText("Ugovor");
  document.addPage([200, 200]).drawText("Aneks");
  return document.save();
}

function asLatin1(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("latin1");
}

test("Croatian OIB validation accepts ISO 7064 check digits and rejects invalid values", () => {
  assert.equal(VALID_OIB.length, 11);
  assert.equal(isValidOib(VALID_OIB), true);
  assert.equal(isValidOib("69435151530"), true);
  assert.equal(isOptionalOib(""), true);
  assert.equal(isValidOib(""), false);
  assert.equal(isValidOib("12345678901"), false);
  assert.equal(isValidOib("1234567890"), false);
  assert.equal(isValidOib("1234567890a"), false);
  assert.equal(isValidOib(`${VALID_OIB.slice(0, 10)}${(Number(VALID_OIB[10]) + 1) % 10}`), false);
  assert.equal(oibCheckDigit("123456789"), null);
  const parsed = employeeSchema.safeParse({
    fullName: "Ana Horvat",
    email: "",
    phone: "",
    jobTitle: "",
    locationId: "loc1",
    role: "EMPLOYEE",
    contractType: "",
    startedOn: "",
    endedOn: "",
    salary: "",
    pin: "1234",
    status: "ACTIVE",
    oib: VALID_OIB,
  });
  assert.equal(parsed.success, true);
  assert.equal(
    employeeSchema.safeParse({
      fullName: "Ana Horvat",
      email: "",
      phone: "",
      jobTitle: "",
      locationId: "loc1",
      role: "EMPLOYEE",
      contractType: "",
      startedOn: "",
      endedOn: "",
      salary: "",
      pin: "1234",
      status: "ACTIVE",
      oib: "12345678901",
    }).success,
    false,
  );
});

test("employee download kinds accept PDF and photos and refuse Excel", () => {
  assert.equal(employeeDownloadKind("application/pdf", "ugovor.pdf"), "pdf");
  assert.equal(employeeDownloadKind("image/jpeg", "sken.jpg"), "jpeg");
  assert.equal(employeeDownloadKind("image/png", "iskaznica.png"), "png");
  assert.equal(employeeDownloadKind("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "sati.xlsx"), "unsupported");
  assert.equal(employeeDownloadKind("image/webp", "foto.webp"), "unsupported");
  assert.equal(encryptedPdfFileName("sken.jpg"), "sken.pdf");
  assert.equal(EMPLOYEE_OIB_MISSING_MESSAGE.includes("OIB"), true);
});

test("encrypting a PDF keeps pages, writes /Encrypt, and opens only with the employee OIB", async () => {
  const source = await samplePdf();
  const encrypted = await encryptDocumentForEmployee({
    bytes: source,
    mimeType: "application/pdf",
    fileName: "ugovor.pdf",
    oib: VALID_OIB,
  });
  const body = asLatin1(encrypted.bytes);
  assert.equal(encrypted.mimeType, "application/pdf");
  assert.equal(encrypted.fileName, "ugovor.pdf");
  assert.equal(body.startsWith("%PDF"), true);
  assert.match(body, /\/Encrypt/);
  await assert.rejects(() => PDFDocument.load(encrypted.bytes));
  await assert.rejects(() => PDFDocument.load(encrypted.bytes, { password: "00000000000" }));
  const opened = await PDFDocument.load(encrypted.bytes, { password: VALID_OIB });
  assert.equal(opened.getPageCount(), 2);
});

test("encrypting a PNG or JPEG wraps a one-page passworded PDF", async () => {
  for (const sample of [
    { bytes: PNG_1X1, mimeType: "image/png", fileName: "iskaznica.png" },
    { bytes: JPEG_1X1, mimeType: "image/jpeg", fileName: "sken.jpg" },
  ]) {
    const encrypted = await encryptDocumentForEmployee({
      bytes: sample.bytes,
      mimeType: sample.mimeType,
      fileName: sample.fileName,
      oib: VALID_OIB,
    });
    const body = asLatin1(encrypted.bytes);
    assert.equal(encrypted.mimeType, "application/pdf");
    assert.equal(encrypted.fileName.endsWith(".pdf"), true);
    assert.equal(body.startsWith("%PDF"), true);
    assert.match(body, /\/Encrypt/);
    await assert.rejects(() => PDFDocument.load(encrypted.bytes));
    const opened = await PDFDocument.load(encrypted.bytes, { password: VALID_OIB });
    assert.equal(opened.getPageCount(), 1);
  }
});

test("employee encryption refuses a missing OIB and unsupported files", async () => {
  const source = await samplePdf();
  await assert.rejects(
    () => encryptDocumentForEmployee({ bytes: source, mimeType: "application/pdf", fileName: "ugovor.pdf", oib: "" }),
    { message: EMPLOYEE_OIB_MISSING_MESSAGE },
  );
  await assert.rejects(
    () =>
      encryptDocumentForEmployee({
        bytes: Buffer.from("xlsx"),
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        fileName: "sati.xlsx",
        oib: VALID_OIB,
      }),
  );
});
