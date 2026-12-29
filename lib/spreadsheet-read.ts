import { inflateRawSync } from "node:zlib";

export type SheetRows = string[][];

function readU16(buf: Buffer, offset: number): number {
  return buf.readUInt16LE(offset);
}

function readU32(buf: Buffer, offset: number): number {
  return buf.readUInt32LE(offset);
}

function findEocd(buf: Buffer): number {
  const min = Math.max(0, buf.length - 22 - 65535);
  for (let i = buf.length - 22; i >= min; i -= 1) {
    if (readU32(buf, i) === 0x06054b50) return i;
  }
  return -1;
}

export function unzipXlsx(buf: Buffer): Map<string, Buffer> {
  const eocd = findEocd(buf);
  if (eocd < 0) throw new Error("Datoteka nije valjani XLSX.");
  const entries = readU16(buf, eocd + 10);
  let offset = readU32(buf, eocd + 16);
  const files = new Map<string, Buffer>();
  for (let i = 0; i < entries; i += 1) {
    if (readU32(buf, offset) !== 0x02014b50) throw new Error("XLSX središnji direktorij nije ispravan.");
    const method = readU16(buf, offset + 10);
    const compressedSize = readU32(buf, offset + 20);
    const nameLen = readU16(buf, offset + 28);
    const extraLen = readU16(buf, offset + 30);
    const commentLen = readU16(buf, offset + 32);
    const localOffset = readU32(buf, offset + 42);
    const name = buf.subarray(offset + 46, offset + 46 + nameLen).toString("utf8");
    const localNameLen = readU16(buf, localOffset + 26);
    const localExtraLen = readU16(buf, localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compressed = buf.subarray(dataStart, dataStart + compressedSize);
    let data: Buffer;
    if (method === 0) data = Buffer.from(compressed);
    else if (method === 8) data = inflateRawSync(compressed);
    else throw new Error("XLSX koristi nepodržanu kompresiju.");
    files.set(name.replaceAll("\\", "/"), data);
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

function xmlDecode(value: string): string {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", "\"")
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const si = xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g);
  for (const match of si) {
    const texts = [...match[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((part) => xmlDecode(part[1]));
    strings.push(texts.join(""));
  }
  return strings;
}

function colIndex(ref: string): number {
  const letters = ref.replace(/[0-9]/g, "");
  let n = 0;
  for (const char of letters) n = n * 26 + (char.charCodeAt(0) - 64);
  return n - 1;
}

function parseSheet(xml: string, shared: string[]): SheetRows {
  const rows: SheetRows = [];
  const rowMatches = xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g);
  for (const rowMatch of rowMatches) {
    const cells: string[] = [];
    const cellMatches = rowMatch[1].matchAll(/<c\b([^>]*?)\/>|<c\b([^>]*)>([\s\S]*?)<\/c>/g);
    for (const cellMatch of cellMatches) {
      const attrs = cellMatch[1] ?? cellMatch[2] ?? "";
      const body = cellMatch[3] ?? "";
      const ref = attrs.match(/\br="([A-Z]+[0-9]+)"/)?.[1];
      const type = attrs.match(/\bt="([^"]+)"/)?.[1] ?? "";
      const index = ref ? colIndex(ref) : cells.length;
      let value = "";
      if (type === "s") {
        const idx = Number(body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? "");
        value = shared[idx] ?? "";
      } else if (type === "inlineStr") {
        value = xmlDecode(body.match(/<t\b[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? "");
      } else if (type === "b") {
        value = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1] === "1" ? "true" : "false";
      } else {
        value = xmlDecode(body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? body.match(/<t\b[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? "");
      }
      while (cells.length < index) cells.push("");
      cells[index] = value;
    }
    rows.push(cells);
  }
  return rows;
}

function xlsxSharedStrings(files: Map<string, Buffer>): string[] {
  const sharedXml = files.get("xl/sharedStrings.xml")?.toString("utf8") ?? "";
  return sharedXml ? parseSharedStrings(sharedXml) : [];
}

function workbookSheetTargets(files: Map<string, Buffer>): { name: string; path: string }[] {
  const workbook = files.get("xl/workbook.xml")?.toString("utf8") ?? "";
  const rels = files.get("xl/_rels/workbook.xml.rels")?.toString("utf8") ?? "";
  const relMap = new Map<string, string>();
  for (const match of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const attrs = match[1] ?? "";
    const id = attrs.match(/\bId="([^"]+)"/)?.[1];
    const target = attrs.match(/\bTarget="([^"]+)"/)?.[1];
    if (id && target) relMap.set(id, target.replace(/^\//, "").replace(/^xl\//, "xl/"));
  }
  const sheets: { name: string; path: string }[] = [];
  for (const match of workbook.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const attrs = match[1] ?? "";
    const name = xmlDecode(attrs.match(/\bname="([^"]+)"/)?.[1] ?? "");
    const rid = attrs.match(/\br:id="([^"]+)"/)?.[1] ?? attrs.match(/\brelationshipId="([^"]+)"/)?.[1];
    const target = rid ? relMap.get(rid) : undefined;
    if (!name || !target) continue;
    const path = target.startsWith("xl/") ? target : `xl/${target.replace(/^\.\//, "")}`;
    sheets.push({ name, path });
  }
  return sheets;
}

export function listXlsxSheetNames(buf: Buffer): string[] {
  return workbookSheetTargets(unzipXlsx(buf)).map((sheet) => sheet.name);
}

export function readXlsxSheetByName(buf: Buffer, wanted: string): SheetRows | null {
  const files = unzipXlsx(buf);
  const shared = xlsxSharedStrings(files);
  const needle = wanted.trim().toLocaleLowerCase("hr-HR");
  const sheet = workbookSheetTargets(files).find((item) => item.name.trim().toLocaleLowerCase("hr-HR") === needle);
  if (!sheet) return null;
  const xml = files.get(sheet.path)?.toString("utf8");
  if (!xml) return null;
  return parseSheet(xml, shared);
}

export function readXlsxRows(buf: Buffer): SheetRows {
  const files = unzipXlsx(buf);
  const shared = xlsxSharedStrings(files);
  const sheetName = [...files.keys()].find((name) => /^xl\/worksheets\/sheet1\.xml$/i.test(name))
    ?? [...files.keys()].find((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name));
  if (!sheetName) throw new Error("XLSX nema radni list.");
  return parseSheet(files.get(sheetName)!.toString("utf8"), shared);
}

export function readXlsxBestSheet(buf: Buffer, preferredNames: string[], headerNeedles: string[]): SheetRows {
  for (const name of preferredNames) {
    const rows = readXlsxSheetByName(buf, name);
    if (rows && rows.length > 0) return rows;
  }
  const files = unzipXlsx(buf);
  const shared = xlsxSharedStrings(files);
  const needles = headerNeedles.map((item) => item.toLocaleLowerCase("hr-HR"));
  for (const sheet of workbookSheetTargets(files)) {
    const xml = files.get(sheet.path)?.toString("utf8");
    if (!xml) continue;
    const rows = parseSheet(xml, shared);
    const header = (rows[0] ?? []).map((cell) => cell.toLocaleLowerCase("hr-HR")).join(" ");
    if (needles.every((needle) => header.includes(needle))) return rows;
  }
  return readXlsxRows(buf);
}

function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 8).join("\n");
  const counts = [
    { delim: ";", n: (sample.match(/;/g) ?? []).length },
    { delim: "\t", n: (sample.match(/\t/g) ?? []).length },
    { delim: ",", n: (sample.match(/,/g) ?? []).length },
  ].sort((a, b) => b.n - a.n);
  return counts[0] && counts[0].n > 0 ? counts[0].delim : ";";
}

export function readCsvRows(text: string): SheetRows {
  const input = text.replace(/^\uFEFF/, "");
  const delimiter = detectDelimiter(input);
  const rows: SheetRows = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === "\"") {
        if (input[i + 1] === "\"") {
          cell += "\"";
          i += 1;
        } else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === "\"") {
      quoted = true;
      continue;
    }
    if (char === delimiter) {
      row.push(cell.trim());
      cell = "";
      continue;
    }
    if (char === "\n") {
      row.push(cell.trim());
      if (row.some((value) => value)) rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    if (char === "\r") continue;
    cell += char;
  }
  row.push(cell.trim());
  if (row.some((value) => value)) rows.push(row);
  return rows;
}

function readHtmlTable(text: string): SheetRows {
  const rows: SheetRows = [];
  const rowMatches = text.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi);
  for (const rowMatch of rowMatches) {
    const cells = [...rowMatch[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) =>
      xmlDecode(cell[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()),
    );
    if (cells.some((value) => value)) rows.push(cells);
  }
  return rows;
}

function isOle(buf: Buffer): boolean {
  return buf.length > 8 && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
}

function readOleWorkbook(buf: Buffer): Buffer {
  const sectorShift = readU16(buf, 0x1e);
  const sectorSize = 1 << sectorShift;
  const fatSectors = readU32(buf, 0x2c);
  const dirStart = readU32(buf, 0x30);
  const miniCutoff = readU32(buf, 0x38);
  const miniFatStart = readU32(buf, 0x3c);
  const difat: number[] = [];
  for (let i = 0; i < 109; i += 1) difat.push(readU32(buf, 0x4c + i * 4));
  const fat: number[] = [];
  for (let i = 0; i < fatSectors; i += 1) {
    const sector = difat[i];
    if (sector >= 0xfffffffe) break;
    const start = 512 + sector * sectorSize;
    for (let j = 0; j < sectorSize; j += 4) fat.push(readU32(buf, start + j));
  }
  const readChain = (start: number, size: number, fatTable: number[], unit: number, base: Buffer, offsetBase: number): Buffer => {
    const chunks: Buffer[] = [];
    let sector = start;
    let remaining = size;
    const seen = new Set<number>();
    while (sector < 0xfffffffe && remaining > 0) {
      if (seen.has(sector)) break;
      seen.add(sector);
      const startOffset = offsetBase + sector * unit;
      const take = Math.min(unit, remaining);
      chunks.push(base.subarray(startOffset, startOffset + take));
      remaining -= take;
      sector = fatTable[sector] ?? 0xfffffffe;
    }
    return Buffer.concat(chunks);
  };
  const dir = readChain(dirStart, sectorSize * 8, fat, sectorSize, buf, 512);
  type DirEntry = { name: string; type: number; start: number; size: number };
  const entries: DirEntry[] = [];
  for (let i = 0; i + 128 <= dir.length; i += 128) {
    const nameLen = readU16(dir, i + 64);
    const name = dir.subarray(i, i + Math.max(0, nameLen - 2)).toString("utf16le");
    entries.push({
      name,
      type: dir[i + 66] ?? 0,
      start: readU32(dir, i + 116),
      size: readU32(dir, i + 120),
    });
  }
  const workbook = entries.find((entry) => entry.type === 2 && /^(Workbook|Book)$/i.test(entry.name));
  if (!workbook) throw new Error("XLS datoteka nema radnu knjigu.");
  if (workbook.size >= miniCutoff) return readChain(workbook.start, workbook.size, fat, sectorSize, buf, 512);
  const root = entries.find((entry) => entry.type === 5);
  if (!root) throw new Error("XLS datoteka nije ispravna.");
  const miniFat: number[] = [];
  if (miniFatStart < 0xfffffffe) {
    const miniFatBuf = readChain(miniFatStart, sectorSize, fat, sectorSize, buf, 512);
    for (let i = 0; i + 4 <= miniFatBuf.length; i += 4) miniFat.push(readU32(miniFatBuf, i));
  }
  const miniStream = readChain(root.start, root.size, fat, sectorSize, buf, 512);
  return readChain(workbook.start, workbook.size, miniFat, 64, miniStream, 0);
}

function decodeRk(rk: number): number {
  let value: number;
  if (rk & 0x02) value = rk >> 2;
  else {
    const buf = Buffer.alloc(8);
    buf.writeUInt32LE(0, 0);
    buf.writeUInt32LE(rk & 0xfffffffc, 4);
    value = buf.readDoubleLE(0);
  }
  if (rk & 0x01) value /= 100;
  return value;
}

function readBiffString(buf: Buffer, offset: number, wideLen16 = true): { text: string; next: number } {
  const charCount = wideLen16 ? readU16(buf, offset) : buf[offset] ?? 0;
  let pos = offset + (wideLen16 ? 2 : 1);
  const flags = buf[pos] ?? 0;
  pos += 1;
  const rich = flags & 0x08 ? readU16(buf, pos) : 0;
  if (flags & 0x08) pos += 2;
  const phonetic = flags & 0x04 ? readU32(buf, pos) : 0;
  if (flags & 0x04) pos += 4;
  const wide = Boolean(flags & 0x01);
  const byteLen = wide ? charCount * 2 : charCount;
  const text = wide ? buf.subarray(pos, pos + byteLen).toString("utf16le") : buf.subarray(pos, pos + byteLen).toString("latin1");
  pos += byteLen + rich * 4 + phonetic;
  return { text, next: pos };
}

function parseSst(chunks: Buffer[]): string[] {
  const buf = Buffer.concat(chunks);
  if (buf.length < 8) return [];
  const unique = readU32(buf, 4);
  const strings: string[] = [];
  let offset = 8;
  while (strings.length < unique && offset < buf.length) {
    const parsed = readBiffString(buf, offset, true);
    strings.push(parsed.text);
    offset = parsed.next;
  }
  return strings;
}

export function readXlsRows(buf: Buffer): SheetRows {
  const workbook = readOleWorkbook(buf);
  const records: { type: number; data: Buffer }[] = [];
  let offset = 0;
  while (offset + 4 <= workbook.length) {
    const type = readU16(workbook, offset);
    const length = readU16(workbook, offset + 2);
    records.push({ type, data: workbook.subarray(offset + 4, offset + 4 + length) });
    offset += 4 + length;
  }
  const sstChunks: Buffer[] = [];
  let collectingSst = false;
  for (const record of records) {
    if (record.type === 0x00fc) {
      sstChunks.push(record.data);
      collectingSst = true;
    } else if (collectingSst && record.type === 0x003c) {
      sstChunks.push(record.data);
    } else if (collectingSst) {
      collectingSst = false;
    }
  }
  const sst = sstChunks.length ? parseSst(sstChunks) : [];
  const grid = new Map<string, string>();
  let maxRow = 0;
  let maxCol = 0;
  const setCell = (row: number, col: number, value: string) => {
    grid.set(`${row}:${col}`, value);
    if (row > maxRow) maxRow = row;
    if (col > maxCol) maxCol = col;
  };
  for (const record of records) {
    const data = record.data;
    if (record.type === 0x00fd && data.length >= 10) {
      setCell(readU16(data, 0), readU16(data, 2), sst[readU32(data, 6)] ?? "");
    } else if (record.type === 0x0203 && data.length >= 14) {
      setCell(readU16(data, 0), readU16(data, 2), String(data.readDoubleLE(6)));
    } else if (record.type === 0x027e && data.length >= 10) {
      setCell(readU16(data, 0), readU16(data, 2), String(decodeRk(readU32(data, 6))));
    } else if (record.type === 0x00bd && data.length >= 6) {
      const row = readU16(data, 0);
      const firstCol = readU16(data, 2);
      const lastCol = readU16(data, data.length - 2);
      let pos = 4;
      for (let col = firstCol; col <= lastCol && pos + 6 <= data.length - 2; col += 1) {
        setCell(row, col, String(decodeRk(readU32(data, pos + 2))));
        pos += 6;
      }
    } else if (record.type === 0x0204 && data.length >= 8) {
      const parsed = readBiffString(data, 6, true);
      setCell(readU16(data, 0), readU16(data, 2), parsed.text);
    } else if (record.type === 0x0006 && data.length >= 14) {
      setCell(readU16(data, 0), readU16(data, 2), String(data.readDoubleLE(6)));
    }
  }
  const rows: SheetRows = [];
  for (let r = 0; r <= maxRow; r += 1) {
    const row: string[] = [];
    for (let c = 0; c <= maxCol; c += 1) row.push(grid.get(`${r}:${c}`) ?? "");
    if (row.some((value) => value)) rows.push(row);
  }
  return rows;
}

export function readSpreadsheetRows(bytes: Buffer, fileName: string): SheetRows {
  const lower = fileName.toLowerCase();
  if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsxRows(bytes);
  if (isOle(bytes) || lower.endsWith(".xls")) {
    if (isOle(bytes)) return readXlsRows(bytes);
    const text = bytes.toString("utf8");
    if (/<table/i.test(text)) return readHtmlTable(text);
  }
  if (lower.endsWith(".csv") || lower.endsWith(".txt") || !lower.endsWith(".xlsx")) {
    const text = bytes.toString("utf8");
    if (/<table/i.test(text)) return readHtmlTable(text);
    return readCsvRows(text);
  }
  return readXlsxRows(bytes);
}
