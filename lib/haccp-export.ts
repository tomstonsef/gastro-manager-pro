import { PDFDocument, StandardFonts, rgb } from "@cantoo/pdf-lib";
import {
  HACCP_CATEGORY_LABELS,
  HACCP_CHECKLIST_LABELS,
  HACCP_DELIVERY_LABELS,
  HACCP_SLOT_LABELS,
  formatTemp,
  formatTempRange,
} from "@/lib/haccp-rules";
import { formatHrDate, zagrebDay } from "@/lib/ops-rules";
import { buildXlsx, type XlsxSheet } from "@/lib/xlsx";

type ExportBundle = {
  companyName: string;
  location: { name: string; address: string | null } | undefined;
  from: string;
  to: string;
  equipment: {
    name: string;
    category: keyof typeof HACCP_CATEGORY_LABELS;
    minTempC: unknown;
    maxTempC: unknown;
    isActive: boolean;
    location?: { name: string };
  }[];
  temps: {
    logDate: Date;
    slot: keyof typeof HACCP_SLOT_LABELS;
    temperatureC: unknown;
    outOfRange: boolean;
    correctiveAction: string | null;
    equipment: { name: string; minTempC: unknown; maxTempC: unknown };
    recordedBy: { fullName: string } | null;
    location: { name: string };
  }[];
  deliveries: {
    receivedAt: Date;
    supplierName: string;
    foodCategory: string;
    receivedTempC: unknown;
    packagingOk: boolean;
    vehicleHygieneOk: boolean;
    expiryChecked: boolean;
    decision: keyof typeof HACCP_DELIVERY_LABELS;
    correctiveAction: string | null;
    recordedBy: { fullName: string } | null;
    location: { name: string };
  }[];
  checklists: {
    runDate: Date;
    kind: keyof typeof HACCP_CHECKLIST_LABELS;
    notes: string | null;
    completedAt: Date | null;
    recordedBy: { fullName: string } | null;
    location: { name: string };
    template: { title: string };
    items: { label: string; checked: boolean; note: string | null }[];
  }[];
};

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function headerLines(bundle: ExportBundle): string[] {
  return [
    bundle.companyName,
    bundle.location ? `${bundle.location.name}${bundle.location.address ? ` · ${bundle.location.address}` : ""}` : "Sve lokacije",
    `HACCP evidencija · ${bundle.from} – ${bundle.to}`,
    "Izvoz za sanitarnu inspekciju (DIRH)",
  ];
}

export function haccpWorkbook(bundle: ExportBundle): Buffer {
  const temps: XlsxSheet = {
    name: "Temperature",
    rows: [
      headerLines(bundle),
      [],
      ["Datum", "Lokacija", "Uređaj", "Termin", "Temperatura °C", "Raspon", "Izvan raspona", "Korektivna mjera", "Upisao"],
      ...bundle.temps.map((row) => [
        isoDate(row.logDate),
        row.location.name,
        row.equipment.name,
        HACCP_SLOT_LABELS[row.slot],
        num(row.temperatureC),
        formatTempRange(num(row.equipment.minTempC), num(row.equipment.maxTempC)),
        row.outOfRange ? "DA" : "NE",
        row.correctiveAction ?? "",
        row.recordedBy?.fullName ?? "",
      ]),
    ],
  };
  const deviations: XlsxSheet = {
    name: "Korektivne mjere",
    rows: [
      ["Datum", "Uređaj", "Termin", "Temperatura °C", "Korektivna mjera", "Upisao"],
      ...bundle.temps.filter((row) => row.outOfRange).map((row) => [
        isoDate(row.logDate),
        row.equipment.name,
        HACCP_SLOT_LABELS[row.slot],
        num(row.temperatureC),
        row.correctiveAction ?? "",
        row.recordedBy?.fullName ?? "",
      ]),
    ],
  };
  const deliveries: XlsxSheet = {
    name: "Prijem robe",
    rows: [
      ["Vrijeme", "Lokacija", "Dobavljač", "Kategorija", "Temp °C", "Ambalaža", "Vozilo", "Rok", "Odluka", "Korektivna mjera", "Upisao"],
      ...bundle.deliveries.map((row) => [
        row.receivedAt.toISOString(),
        row.location.name,
        row.supplierName,
        row.foodCategory,
        num(row.receivedTempC),
        row.packagingOk ? "OK" : "NE",
        row.vehicleHygieneOk ? "OK" : "NE",
        row.expiryChecked ? "OK" : "NE",
        HACCP_DELIVERY_LABELS[row.decision],
        row.correctiveAction ?? "",
        row.recordedBy?.fullName ?? "",
      ]),
    ],
  };
  const checklists: XlsxSheet = {
    name: "Check-liste",
    rows: [
      ["Datum", "Lokacija", "Vrsta", "Stavka", "Označeno", "Bilješka", "Završeno", "Upisao"],
      ...bundle.checklists.flatMap((run) =>
        run.items.map((item) => [
          isoDate(run.runDate),
          run.location.name,
          HACCP_CHECKLIST_LABELS[run.kind],
          item.label,
          item.checked ? "DA" : "NE",
          item.note ?? "",
          run.completedAt ? "DA" : "NE",
          run.recordedBy?.fullName ?? "",
        ]),
      ),
    ],
  };
  const devices: XlsxSheet = {
    name: "Uređaji",
    rows: [
      ["Uređaj", "Kategorija", "Min °C", "Max °C", "Aktivan"],
      ...bundle.equipment.map((row) => [
        row.name,
        HACCP_CATEGORY_LABELS[row.category],
        num(row.minTempC),
        num(row.maxTempC),
        row.isActive ? "DA" : "NE",
      ]),
    ],
  };
  return buildXlsx([temps, deviations, deliveries, checklists, devices]);
}

function ascii(text: string): string {
  return text
    .replaceAll("č", "c").replaceAll("ć", "c").replaceAll("š", "s").replaceAll("ž", "z").replaceAll("đ", "d")
    .replaceAll("Č", "C").replaceAll("Ć", "C").replaceAll("Š", "S").replaceAll("Ž", "Z").replaceAll("Đ", "D");
}

export async function haccpPdf(bundle: ExportBundle): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([595, 842]);
  let y = 800;
  const write = (text: string, size = 10, useBold = false) => {
    if (y < 48) {
      page = pdf.addPage([595, 842]);
      y = 800;
    }
    page.drawText(ascii(text).slice(0, 110), { x: 40, y, size, font: useBold ? bold : font, color: rgb(0.15, 0.13, 0.38) });
    y -= size + 6;
  };
  for (const line of headerLines(bundle)) write(line, 12, true);
  write(`Ispis: ${formatHrDate(new Date(`${zagrebDay(new Date())}T00:00:00Z`))}`, 9);
  y -= 8;
  write("Matrica temperatura", 12, true);
  for (const row of bundle.temps) {
    const temp = num(row.temperatureC);
    write(
      `${isoDate(row.logDate)}  ${HACCP_SLOT_LABELS[row.slot]}  ${row.equipment.name}  ${temp === null ? "-" : `${formatTemp(temp)} C`}${row.outOfRange ? "  IZVAN RASPONA" : ""}`,
      9,
    );
    if (row.outOfRange && row.correctiveAction) write(`  Korektivna mjera: ${row.correctiveAction}`, 8);
  }
  y -= 6;
  write("Prijem robe", 12, true);
  for (const row of bundle.deliveries) {
    write(`${zagrebDay(row.receivedAt)}  ${row.supplierName}  ${row.foodCategory}  ${HACCP_DELIVERY_LABELS[row.decision]}`, 9);
    if (row.correctiveAction) write(`  ${row.correctiveAction}`, 8);
  }
  y -= 6;
  write("Check-liste smjene", 12, true);
  for (const run of bundle.checklists) {
    const done = run.items.filter((item) => item.checked).length;
    write(`${isoDate(run.runDate)}  ${HACCP_CHECKLIST_LABELS[run.kind]}  ${done}/${run.items.length}`, 9);
  }
  return Buffer.from(await pdf.save());
}
