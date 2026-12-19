import type { UserRole } from "@prisma/client";

export const SLINAVAC_STATUSES = ["PENDING_REMARIS", "DRAFT_IN_REMARIS", "POSTED", "NEEDS_REVIEW"] as const;
export type SlinavacStatus = (typeof SLINAVAC_STATUSES)[number];

export const SLINAVAC_STATUS_LABELS: Record<SlinavacStatus, string> = {
  PENDING_REMARIS: "Čeka unos u Remaris",
  DRAFT_IN_REMARIS: "Nacrt u Remarisu",
  POSTED: "Provedeno",
  NEEDS_REVIEW: "Za provjeru",
};

export const SLINAVAC_STATUS_FILTERS: Array<{ value: "" | SlinavacStatus; label: string }> = [
  { value: "", label: "Svi" },
  { value: "PENDING_REMARIS", label: "Čeka Remaris" },
  { value: "DRAFT_IN_REMARIS", label: "Nacrt u Remarisu" },
  { value: "POSTED", label: "Provedeno" },
  { value: "NEEDS_REVIEW", label: "Za provjeru" },
];

export const SLINAVAC_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
export const SLINAVAC_ACCEPT = "image/*,application/pdf";
export const MAX_SLINAVAC_BYTES = 15 * 1024 * 1024;
export const SLINAVAC_TYPE_ERROR = "Dozvoljeni su PDF, JPG, PNG i WEBP do 15 MB.";
export const DEFAULT_SLINAVAC_LOCATION_NAMES = ["ZAP Kitchen & Bar", "Zap Kitchen and Bar", "ZAP Kitchen and Bar"] as const;
export const SLINAVAC_LOCATION_HINTS = ["ZAP Kitchen & Bar", "ZAP Gripe"] as const;

export type SlinavacItem = {
  rawName: string;
  remarisArticle: string | null;
  remarisGroup: string | null;
  quantity: number | null;
  unit: string | null;
  netUnitPrice: number | null;
  netTotal: number | null;
  vatRate: number | null;
  vatAmount: number | null;
  grossTotal: number | null;
};

export type SlinavacWebhookPayload = {
  event: "slinavac.uploaded";
  receiptId: string;
  companyId: string;
  locationName: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  downloadPath: string;
  statusPath: string;
  createdAt: string;
};

const MANAGER_ROLES: ReadonlySet<UserRole> = new Set(["OWNER", "MANAGER", "ADMIN"]);

export function canManageSlinavci(role: UserRole): boolean {
  return MANAGER_ROLES.has(role);
}

export function canDeleteSlinavac(role: UserRole): boolean {
  return role === "OWNER" || role === "MANAGER" || role === "ADMIN";
}

export function isSlinavacStatus(value: unknown): value is SlinavacStatus {
  return typeof value === "string" && (SLINAVAC_STATUSES as readonly string[]).includes(value);
}

export function slinavacStatusLabel(status: SlinavacStatus, remarisDocNumber?: string | null, reviewNote?: string | null): string {
  const base = SLINAVAC_STATUS_LABELS[status];
  if (status === "DRAFT_IN_REMARIS" && remarisDocNumber?.trim()) return `${base} · Br. ${remarisDocNumber.trim()}`;
  if (status === "NEEDS_REVIEW" && reviewNote?.trim()) return `${base} · ${reviewNote.trim()}`;
  return base;
}

export function slinavacStatusClass(status: SlinavacStatus): string {
  if (status === "POSTED") return "tag ready";
  if (status === "NEEDS_REVIEW") return "tag bad";
  if (status === "PENDING_REMARIS" || status === "DRAFT_IN_REMARIS") return "tag warn";
  return "tag";
}

function extensionOf(fileName: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(fileName.trim());
  return match?.[1]?.toLowerCase() ?? "";
}

export function sniffSlinavacMagic(bytes: Uint8Array): string | null {
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "application/pdf";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export function sniffSlinavacMime(bytes: Uint8Array, fileName = "", declared = ""): string | null {
  const magic = sniffSlinavacMagic(bytes);
  if (magic) return magic;
  if (bytes.length > 0) return null;
  const mime = declared.trim().toLowerCase();
  if (mime === "image/jpg") return "image/jpeg";
  if (SLINAVAC_MIME.has(mime)) return mime;
  const ext = extensionOf(fileName);
  if (ext === "pdf") return "application/pdf";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return null;
}

export function isAllowedSlinavac(mime: string, size: number, fileName?: string, bytes?: Uint8Array): boolean {
  if (size <= 0 || size > MAX_SLINAVAC_BYTES) return false;
  const resolved = sniffSlinavacMime(bytes ?? new Uint8Array(), fileName ?? "", mime);
  return resolved !== null && SLINAVAC_MIME.has(resolved);
}

export function resolvedSlinavacMime(mime: string, fileName = "", bytes?: Uint8Array): string {
  return sniffSlinavacMime(bytes ?? new Uint8Array(), fileName, mime) ?? mime;
}

export function safeSlinavacFileName(fileName: string): string {
  return fileName.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "slinavac";
}

export function slinavacStorageKey(companyId: string, receiptId: string, fileName: string): string {
  return `${companyId}/slinavci/${receiptId}/${safeSlinavacFileName(fileName)}`;
}

export function normalizeLocationName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function pickDefaultSlinavacLocation<T extends { id: string; name: string }>(locations: T[]): T | null {
  if (locations.length === 0) return null;
  const wanted = DEFAULT_SLINAVAC_LOCATION_NAMES.map(normalizeLocationName);
  const match = locations.find((location) => wanted.includes(normalizeLocationName(location.name)));
  return match ?? locations[0] ?? null;
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.trim().replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asOptionalString(value: unknown, max: number): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

export function parseSlinavacItems(value: unknown): SlinavacItem[] | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) throw new Error("Stavke računa nisu ispravne.");
  if (value.length > 200) throw new Error("Račun ima previše stavki.");
  return value.map((row, index) => {
    if (!row || typeof row !== "object") throw new Error(`Stavka ${index + 1} nije ispravna.`);
    const item = row as Record<string, unknown>;
    const rawName = asOptionalString(item.rawName, 200);
    if (!rawName) throw new Error(`Stavka ${index + 1} nema naziv.`);
    return {
      rawName,
      remarisArticle: asOptionalString(item.remarisArticle, 200),
      remarisGroup: asOptionalString(item.remarisGroup, 80),
      quantity: asFiniteNumber(item.quantity),
      unit: asOptionalString(item.unit, 20),
      netUnitPrice: asFiniteNumber(item.netUnitPrice),
      netTotal: asFiniteNumber(item.netTotal),
      vatRate: asFiniteNumber(item.vatRate),
      vatAmount: asFiniteNumber(item.vatAmount),
      grossTotal: asFiniteNumber(item.grossTotal),
    };
  });
}

export function groupSlinavacItems(items: SlinavacItem[]): Array<{ group: string; items: SlinavacItem[] }> {
  const grouped = new Map<string, SlinavacItem[]>();
  for (const item of items) {
    const key = item.remarisGroup?.trim() || "Bez Remaris grupe";
    grouped.set(key, [...(grouped.get(key) ?? []), item]);
  }
  return [...grouped.entries()].map(([group, groupItems]) => ({ group, items: groupItems }));
}

export function parseOptionalMoney(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = asFiniteNumber(value);
  if (parsed === null || parsed < 0 || parsed > 9_999_999.99) throw new Error("Iznos nije ispravan.");
  return Math.round(parsed * 100) / 100;
}

export function parseOptionalDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value !== "string") throw new Error("Datum računa nije ispravan.");
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const date = new Date(`${trimmed}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) throw new Error("Datum računa nije ispravan.");
    return date;
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) throw new Error("Datum računa nije ispravan.");
  return date;
}

export function parseOptionalBoolean(value: unknown): boolean | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "boolean") return value;
  if (value === "true" || value === "1" || value === "da") return true;
  if (value === "false" || value === "0" || value === "ne") return false;
  throw new Error("R-1 provjera nije ispravna.");
}

export type SlinavacPatch = {
  status?: SlinavacStatus;
  remarisDocNumber?: string | null;
  reviewNote?: string | null;
  supplierName?: string | null;
  receiptDate?: Date | null;
  invoiceNumber?: string | null;
  paymentMethod?: string | null;
  isR1Verified?: boolean | null;
  netAmount?: number | null;
  vatAmount?: number | null;
  grossAmount?: number | null;
  itemsJson?: SlinavacItem[] | null;
};

export function parseSlinavacPatch(body: unknown): SlinavacPatch {
  if (!body || typeof body !== "object") throw new Error("Provjerite unesene podatke.");
  const input = body as Record<string, unknown>;
  const patch: SlinavacPatch = {};
  if ("status" in input) {
    if (!isSlinavacStatus(input.status)) throw new Error("Status nije ispravan.");
    patch.status = input.status;
  }
  if ("remarisDocNumber" in input) patch.remarisDocNumber = asOptionalString(input.remarisDocNumber, 40);
  if ("reviewNote" in input) patch.reviewNote = asOptionalString(input.reviewNote, 500);
  if ("supplierName" in input) patch.supplierName = asOptionalString(input.supplierName, 160);
  if ("receiptDate" in input) patch.receiptDate = parseOptionalDate(input.receiptDate);
  if ("invoiceNumber" in input) patch.invoiceNumber = asOptionalString(input.invoiceNumber, 80);
  if ("paymentMethod" in input) patch.paymentMethod = asOptionalString(input.paymentMethod, 80);
  if ("isR1Verified" in input) patch.isR1Verified = parseOptionalBoolean(input.isR1Verified);
  if ("netAmount" in input) patch.netAmount = parseOptionalMoney(input.netAmount);
  if ("vatAmount" in input) patch.vatAmount = parseOptionalMoney(input.vatAmount);
  if ("grossAmount" in input) patch.grossAmount = parseOptionalMoney(input.grossAmount);
  if ("itemsJson" in input) patch.itemsJson = parseSlinavacItems(input.itemsJson);
  if (Object.keys(patch).length === 0) throw new Error("Nema izmjena za spremanje.");
  if (patch.status === "NEEDS_REVIEW" && "reviewNote" in patch && !patch.reviewNote) {
    throw new Error("Za status Za provjeru upišite bilješku.");
  }
  return patch;
}

export function buildSlinavacWebhookPayload(input: {
  receiptId: string;
  companyId: string;
  locationName: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date | string;
}): SlinavacWebhookPayload {
  const createdAt = typeof input.createdAt === "string" ? input.createdAt : input.createdAt.toISOString();
  return {
    event: "slinavac.uploaded",
    receiptId: input.receiptId,
    companyId: input.companyId,
    locationName: input.locationName,
    fileName: input.fileName,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    downloadPath: `/api/slinavci/${input.receiptId}/file`,
    statusPath: `/api/slinavci/${input.receiptId}`,
    createdAt,
  };
}

export function truncateWebhookError(message: string, secrets: string[] = []): string {
  let cleaned = message.replace(/\s+/g, " ").trim() || "Webhook nije uspio.";
  for (const secret of secrets) {
    const value = secret.trim();
    if (value) cleaned = cleaned.split(value).join("[skriveno]");
  }
  cleaned = cleaned.replace(/Bearer\s+\S+/gi, "Bearer [skriveno]");
  return cleaned.slice(0, 280);
}

export function decimalToNumber(value: { toString(): string } | number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
