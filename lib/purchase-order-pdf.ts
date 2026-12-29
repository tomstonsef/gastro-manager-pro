import { PDFDocument, StandardFonts, rgb } from "@cantoo/pdf-lib";
import { formatEur } from "@/lib/phase2-rules";

function ascii(text: string): string {
  return text
    .replaceAll("č", "c").replaceAll("ć", "c").replaceAll("š", "s").replaceAll("ž", "z").replaceAll("đ", "d")
    .replaceAll("Č", "C").replaceAll("Ć", "C").replaceAll("Š", "S").replaceAll("Ž", "Z").replaceAll("Đ", "D");
}

export async function purchaseOrderPdf(order: {
  orderNumber: string;
  status: string;
  supplierName: string;
  locationName: string;
  totalNet: number;
  notes: string | null;
  lines: { name: string; unit: string; quantity: number; unitPriceNet: number; lineNet: number }[];
}): Promise<Buffer> {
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
  write("PONGRAC d.o.o. · Split", 12, true);
  write(`Narudzbenica ${order.orderNumber}`, 14, true);
  write(`Objekt: ${order.locationName}`);
  write(`Dobavljac: ${order.supplierName}`);
  write(`Status: ${order.status}`);
  write("Iznosi su bez PDV-a. Dokument se ne salje dobavljacu automatski.");
  y -= 8;
  for (const line of order.lines) {
    write(`${line.name}  ${line.quantity.toLocaleString("hr-HR")} ${line.unit}  x ${formatEur(line.unitPriceNet)}  = ${formatEur(line.lineNet)}`, 9);
  }
  y -= 6;
  write(`Ukupno bez PDV-a: ${formatEur(order.totalNet)}`, 12, true);
  if (order.notes) write(`Napomena: ${order.notes}`, 9);
  write("Ispis / preuzimanje. Rucno slanje tek nakon odobrenja.", 8);
  return Buffer.from(await pdf.save());
}
