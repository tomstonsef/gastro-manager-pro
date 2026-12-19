import { COMPLIANCE_CATEGORY_LABELS, COMPLIANCE_STATUS_LABELS, type ComplianceStatus } from "@/lib/compliance-rules";
import { buildXlsx } from "@/lib/xlsx";

export function complianceWorkbook(
  companyName: string,
  rows: {
    title: string;
    category: keyof typeof COMPLIANCE_CATEGORY_LABELS;
    location: { name: string };
    providerName: string | null;
    providerPhone: string | null;
    providerEmail: string | null;
    lastInspectionDate: Date;
    validityMonths: number;
    expiresAt: Date;
    status: ComplianceStatus;
    notes: string | null;
    fileName: string | null;
  }[],
): Buffer {
  return buildXlsx([
    {
      name: "Rokovi i atesti",
      rows: [
        [companyName],
        ["Registar zakonskih i tehničkih rokova"],
        [],
        ["Lokacija", "Naziv", "Kategorija", "Izvođač", "Telefon", "E-mail", "Zadnji pregled", "Mjeseci", "Istječe", "Status", "Datoteka", "Bilješka"],
        ...rows.map((row) => [
          row.location.name,
          row.title,
          COMPLIANCE_CATEGORY_LABELS[row.category],
          row.providerName ?? "",
          row.providerPhone ?? "",
          row.providerEmail ?? "",
          row.lastInspectionDate.toISOString().slice(0, 10),
          row.validityMonths,
          row.expiresAt.toISOString().slice(0, 10),
          COMPLIANCE_STATUS_LABELS[row.status],
          row.fileName ?? "",
          row.notes ?? "",
        ]),
      ],
    },
  ]);
}
