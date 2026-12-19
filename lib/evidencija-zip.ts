import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";
import type { UserRole } from "@prisma/client";
import { canSeeWorkTimeEvidence } from "@/lib/document-access";
import { XLSX_MIME } from "@/lib/ops-rules";

export const EVIDENCIJA_ZIP_EMPTY_ERROR = "Nema spremljenih Excel evidencija rada.";
export const EVIDENCIJA_ZIP_FORBIDDEN_ERROR = "Nemate ovlast za preuzimanje evidencija rada.";

const ZIP_LOCAL = 0x04034b50;
const ZIP_CENTRAL = 0x02014b50;
const ZIP_END = 0x06054b50;
const UTF8_FLAG = 0x0800;
const DEFLATE = 8;
const MAX_ZIP_NAME = 120;

export type EvidencijaZipSource = {
  fileName: string | null;
  title: string;
  mimeType?: string | null;
  user?: { fullName: string } | null;
};

export type ZipArchiveEntry = {
  name: string;
  data: Uint8Array;
};

export function canDownloadEvidencijaZip(role: UserRole): boolean {
  return canSeeWorkTimeEvidence(role);
}

export function evidencijaZipDownloadName(isoDay: string): string {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(isoDay) ? isoDay : "export";
  return `Evidencija_rada_svi_radnici_${day}.zip`;
}

export function isEvidencijaWorkbook(document: { fileName: string | null; mimeType?: string | null }): boolean {
  const name = document.fileName?.trim().toLowerCase() ?? "";
  const mime = document.mimeType?.trim().toLowerCase() ?? "";
  if (name.endsWith(".xlsx")) return true;
  if (mime === XLSX_MIME) return true;
  return !name && (!mime || mime === "application/octet-stream");
}

export function sanitizeEvidencijaZipFileName(raw: string): string {
  const base = raw.replaceAll("\\", "/").split("/").pop() ?? "";
  let name = base
    .replace(/[\u0000-\u001f<>:"|?*]/g, "_")
    .replace(/\s+/g, " ")
    .replace(/^\.+/, "")
    .trim();
  if (!name) name = "Evidencija_rada";
  if (!name.toLowerCase().endsWith(".xlsx")) {
    name = `${name.replace(/\.[^.]+$/, "") || "Evidencija_rada"}.xlsx`;
  }
  if (name.length > MAX_ZIP_NAME) {
    name = `${name.slice(0, MAX_ZIP_NAME - 5).replace(/\.+$/, "")}.xlsx`;
  }
  return name;
}

export function evidencijaZipEntryName(document: EvidencijaZipSource): string {
  const original = document.fileName?.trim();
  if (original) return sanitizeEvidencijaZipFileName(original);
  const person = document.user?.fullName?.trim() || document.title.trim() || "Radnik";
  return sanitizeEvidencijaZipFileName(`${person}_Evidencija_rada.xlsx`);
}

export function dedupeZipFileNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    const safe = sanitizeEvidencijaZipFileName(name);
    let candidate = safe;
    let suffix = 2;
    while (used.has(candidate.toLowerCase())) {
      candidate = withNumericSuffix(safe, suffix);
      suffix += 1;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

export function evidencijaZipEntryNames(documents: EvidencijaZipSource[]): string[] {
  return dedupeZipFileNames(documents.map(evidencijaZipEntryName));
}

export function buildZipArchive(entries: ZipArchiveEntry[], now = new Date()): Buffer {
  const { dosTime, dosDate } = dosDateTime(now);
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = Buffer.from(entry.name, "utf8");
    const data = Buffer.from(entry.data);
    const compressed = deflateRawSync(data);
    const checksum = crc32(data) >>> 0;
    const local = Buffer.concat([
      u32(ZIP_LOCAL),
      u16(20),
      u16(UTF8_FLAG),
      u16(DEFLATE),
      u16(dosTime),
      u16(dosDate),
      u32(checksum),
      u32(compressed.length),
      u32(data.length),
      u16(nameBytes.length),
      u16(0),
      nameBytes,
      compressed,
    ]);
    const central = Buffer.concat([
      u32(ZIP_CENTRAL),
      u16(20),
      u16(20),
      u16(UTF8_FLAG),
      u16(DEFLATE),
      u16(dosTime),
      u16(dosDate),
      u32(checksum),
      u32(compressed.length),
      u32(data.length),
      u16(nameBytes.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      nameBytes,
    ]);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }

  const centralDirectory = Buffer.concat(centrals);
  const end = Buffer.concat([
    u32(ZIP_END),
    u16(0),
    u16(0),
    u16(entries.length),
    u16(entries.length),
    u32(centralDirectory.length),
    u32(offset),
    u16(0),
  ]);
  return Buffer.concat([...locals, centralDirectory, end]);
}

export function listZipEntries(archive: Uint8Array): Array<{ name: string; data: Buffer }> {
  const bytes = Buffer.from(archive);
  const entries: Array<{ name: string; data: Buffer }> = [];
  let offset = 0;
  while (offset + 30 <= bytes.length && bytes.readUInt32LE(offset) === ZIP_LOCAL) {
    const method = bytes.readUInt16LE(offset + 8);
    const compressedSize = bytes.readUInt32LE(offset + 18);
    const nameLength = bytes.readUInt16LE(offset + 26);
    const extraLength = bytes.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) break;
    const name = bytes.subarray(nameStart, nameStart + nameLength).toString("utf8");
    const payload = bytes.subarray(dataStart, dataEnd);
    const data = method === DEFLATE ? inflateRawSync(payload) : Buffer.from(payload);
    entries.push({ name, data });
    offset = dataEnd;
  }
  return entries;
}

function withNumericSuffix(fileName: string, suffix: number): string {
  const stem = fileName.replace(/\.xlsx$/i, "");
  return sanitizeEvidencijaZipFileName(`${stem}_${suffix}.xlsx`);
}

function dosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const dosTime = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | (Math.floor(date.getSeconds() / 2) & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0xf) << 5) | (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function u16(value: number): Buffer {
  const buffer = Buffer.alloc(2);
  buffer.writeUInt16LE(value);
  return buffer;
}

function u32(value: number): Buffer {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32LE(value >>> 0);
  return buffer;
}
