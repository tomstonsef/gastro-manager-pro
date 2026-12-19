import { daysUntilExpiry } from "@/lib/ops-rules";

export const COMPLIANCE_CATEGORIES = [
  "ELECTRICAL",
  "GAS",
  "FIRE_SAFETY",
  "HOOD_VENTILATION",
  "DDD",
  "OCCUPATIONAL_SAFETY",
  "SCALES",
  "SANITARY",
  "PERMITS_OTHER",
] as const;

export type ComplianceCategoryName = (typeof COMPLIANCE_CATEGORIES)[number];

export const COMPLIANCE_CATEGORY_LABELS: Record<ComplianceCategoryName, string> = {
  ELECTRICAL: "Elektroinstalacije i gromobran",
  GAS: "Plinske instalacije i trošila",
  FIRE_SAFETY: "Vatrogasni aparati i hidranti",
  HOOD_VENTILATION: "Čišćenje nape i ventilacije",
  DDD: "Dezinsekcija, deratizacija, dezinfekcija",
  OCCUPATIONAL_SAFETY: "Zaštita na radu / radni okoliš",
  SCALES: "Baždarenje vaga",
  SANITARY: "Sanitarni / higijenski dokumenti",
  PERMITS_OTHER: "MTU, rješenja i ostalo",
};

export const COMPLIANCE_STATUSES = ["EXPIRED", "EXPIRING_7D", "EXPIRING_14D", "EXPIRING_30D", "VALID"] as const;
export type ComplianceStatus = (typeof COMPLIANCE_STATUSES)[number];

export const COMPLIANCE_STATUS_LABELS: Record<ComplianceStatus, string> = {
  EXPIRED: "Isteklo",
  EXPIRING_7D: "Istječe za 7 dana",
  EXPIRING_14D: "Istječe za 14 dana",
  EXPIRING_30D: "Istječe za 30 dana",
  VALID: "Važeće",
};

export const CERTIFICATE_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
export const CERTIFICATE_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";
export const CERTIFICATE_TYPE_ERROR = "Dozvoljeni su PDF, JPG, PNG i WEBP do 4 MB.";
export const MAX_CERTIFICATE_BYTES = 4 * 1024 * 1024;

export function isComplianceCategory(value: string): value is ComplianceCategoryName {
  return (COMPLIANCE_CATEGORIES as readonly string[]).includes(value);
}

export function addMonthsIso(isoDate: string, months: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1 + months;
  const day = Number(match[3]);
  const target = new Date(Date.UTC(year, monthIndex, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

export function complianceStatus(expiresAt: Date | null, now: Date): ComplianceStatus {
  const days = daysUntilExpiry(expiresAt, now);
  if (days === null) return "VALID";
  if (days < 0) return "EXPIRED";
  if (days <= 7) return "EXPIRING_7D";
  if (days <= 14) return "EXPIRING_14D";
  if (days <= 30) return "EXPIRING_30D";
  return "VALID";
}

export function complianceNeedsAttention(status: ComplianceStatus): boolean {
  return status !== "VALID";
}

export function resolvedCertificateMime(mime: string, fileName = ""): string {
  if (CERTIFICATE_MIME.has(mime)) return mime;
  const lower = fileName.toLowerCase();
  const loose = !mime || mime === "application/octet-stream";
  if (!loose) return mime;
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return mime;
}

export function isAllowedCertificate(mime: string, size: number, fileName?: string): boolean {
  if (size <= 0 || size > MAX_CERTIFICATE_BYTES) return false;
  return CERTIFICATE_MIME.has(resolvedCertificateMime(mime, fileName ?? ""));
}

export function parseValidityMonths(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").trim());
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 120) return null;
  return parsed;
}
