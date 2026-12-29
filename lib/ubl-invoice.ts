import { isValidOib } from "@/lib/oib";
import { roundMoney, roundPrice } from "@/lib/food-cost-rules";

export type UblVatSplit = {
  vatRatePct: number;
  taxableAmount: number;
  taxAmount: number;
};

export type UblInvoiceLine = {
  lineIndex: number;
  articleName: string;
  quantity: number;
  unitPriceNet: number;
  lineTotalNet: number;
  vatRatePct: number;
  vatAmount: number;
};

export type ParsedUblInvoice = {
  documentType: "INVOICE" | "CREDIT_NOTE";
  invoiceNumber: string;
  issueDate: string;
  dueDate: string | null;
  currency: string;
  supplierOib: string;
  supplierName: string;
  buyerOib: string;
  netAmount: number;
  vatAmount: number;
  grossAmount: number;
  vatSplits: UblVatSplit[];
  lines: UblInvoiceLine[];
};

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

function localXml(xml: string): string {
  return xml
    .replace(/^\uFEFF/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\/?([A-Za-z_][\w.-]*):/g, (match) => match.replace(/[A-Za-z_][\w.-]*:/, ""));
}

function firstTag(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? decodeXml(match[1] ?? "") : null;
}

function firstBlock(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?</${tag}>`, "i"));
  return match ? match[0] : null;
}

function allBlocks(xml: string, tag: string): string[] {
  return [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?</${tag}>`, "gi"))].map((match) => match[0]);
}

function parseAmount(value: string | null): number | null {
  if (!value) return null;
  const normalized = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function digitsOib(value: string | null): string {
  if (!value) return "";
  const digits = value.replace(/\D/g, "");
  if (digits.length >= 11) return digits.slice(-11);
  return digits;
}

function partyOib(partyXml: string | null): string {
  if (!partyXml) return "";
  const endpoint = firstTag(partyXml, "EndpointID");
  const taxId = firstTag(firstBlock(partyXml, "PartyTaxScheme") ?? "", "CompanyID");
  const legalId = firstTag(firstBlock(partyXml, "PartyLegalEntity") ?? "", "CompanyID");
  const ident = firstTag(firstBlock(partyXml, "PartyIdentification") ?? "", "ID");
  for (const candidate of [endpoint, taxId, legalId, ident]) {
    const oib = digitsOib(candidate);
    if (isValidOib(oib)) return oib;
  }
  return digitsOib(endpoint) || digitsOib(taxId) || digitsOib(legalId) || digitsOib(ident);
}

function partyName(partyXml: string | null): string {
  if (!partyXml) return "";
  return firstTag(firstBlock(partyXml, "PartyLegalEntity") ?? "", "RegistrationName")
    || firstTag(firstBlock(partyXml, "PartyName") ?? "", "Name")
    || firstTag(partyXml, "RegistrationName")
    || firstTag(partyXml, "Name")
    || "";
}

function isoDate(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

export function parseUblInvoice(xml: string): { ok: true; invoice: ParsedUblInvoice } | { ok: false; error: string } {
  if (!xml || xml.length < 40) return { ok: false, error: "XML eRačuna je prazan ili prekratak." };
  if (xml.length > 4 * 1024 * 1024) return { ok: false, error: "XML eRačuna je veći od 4 MB." };
  const local = localXml(xml);
  const isCredit = /<CreditNote[\s>]/i.test(local);
  const isInvoice = /<Invoice[\s>]/i.test(local);
  if (!isCredit && !isInvoice) return { ok: false, error: "Datoteka nije UBL Invoice ni CreditNote." };
  const root = firstBlock(local, isCredit ? "CreditNote" : "Invoice") ?? local;
  const invoiceNumber = firstTag(root, "ID");
  const issueDate = isoDate(firstTag(root, "IssueDate"));
  if (!invoiceNumber) return { ok: false, error: "Nedostaje broj računa (cbc:ID)." };
  if (!issueDate) return { ok: false, error: "Nedostaje datum izdavanja (cbc:IssueDate)." };

  const supplierParty = firstBlock(root, "AccountingSupplierParty");
  const customerParty = firstBlock(root, "AccountingCustomerParty");
  const supplierOib = partyOib(supplierParty);
  const supplierName = partyName(supplierParty);
  if (!supplierName) return { ok: false, error: "Nedostaje naziv dobavljača." };
  if (supplierOib && !isValidOib(supplierOib)) {
    return { ok: false, error: "OIB dobavljača nije ispravan." };
  }

  const monetary = firstBlock(root, "LegalMonetaryTotal") ?? firstBlock(root, "RequestedMonetaryTotal") ?? root;
  const taxTotal = firstBlock(root, "TaxTotal");
  const netAmount = parseAmount(firstTag(monetary, "TaxExclusiveAmount")) ?? parseAmount(firstTag(monetary, "LineExtensionAmount"));
  const grossAmount = parseAmount(firstTag(monetary, "TaxInclusiveAmount")) ?? parseAmount(firstTag(monetary, "PayableAmount"));
  const vatAmount = parseAmount(taxTotal ? firstTag(taxTotal, "TaxAmount") : null)
    ?? (netAmount !== null && grossAmount !== null ? roundMoney(grossAmount - netAmount) : null);
  if (netAmount === null || vatAmount === null || grossAmount === null) {
    return { ok: false, error: "Nedostaju neto iznos, PDV ili bruto iznos računa." };
  }

  const vatSplits: UblVatSplit[] = allBlocks(taxTotal ?? "", "TaxSubtotal").map((block) => {
    const category = firstBlock(block, "TaxCategory") ?? block;
    return {
      vatRatePct: parseAmount(firstTag(category, "Percent")) ?? 0,
      taxableAmount: roundMoney(parseAmount(firstTag(block, "TaxableAmount")) ?? 0),
      taxAmount: roundMoney(parseAmount(firstTag(block, "TaxAmount")) ?? 0),
    };
  });

  const lineTag = isCredit ? "CreditNoteLine" : "InvoiceLine";
  const qtyTag = isCredit ? "CreditedQuantity" : "InvoicedQuantity";
  const sign = isCredit ? -1 : 1;
  const lines: UblInvoiceLine[] = allBlocks(root, lineTag).map((block, index) => {
    const item = firstBlock(block, "Item") ?? block;
    const price = firstBlock(block, "Price") ?? block;
    const taxCategory = firstBlock(item, "ClassifiedTaxCategory") ?? firstBlock(block, "TaxTotal") ?? "";
    const quantity = Math.abs(parseAmount(firstTag(block, qtyTag)) ?? 0);
    const lineTotal = Math.abs(parseAmount(firstTag(block, "LineExtensionAmount")) ?? 0);
    const unitPrice = parseAmount(firstTag(price, "PriceAmount"))
      ?? (quantity > 0 ? lineTotal / quantity : lineTotal);
    const vatRatePct = parseAmount(firstTag(taxCategory, "Percent")) ?? vatSplits[0]?.vatRatePct ?? 0;
    const vatLine = roundMoney(lineTotal * (vatRatePct / 100));
    return {
      lineIndex: index,
      articleName: firstTag(item, "Name") || firstTag(item, "Description") || `Stavka ${index + 1}`,
      quantity: sign * quantity,
      unitPriceNet: roundPrice(Math.abs(unitPrice)),
      lineTotalNet: roundMoney(sign * lineTotal),
      vatRatePct,
      vatAmount: roundMoney(sign * vatLine),
    };
  });
  if (lines.length === 0) return { ok: false, error: "Račun nema stavki." };

  return {
    ok: true,
    invoice: {
      documentType: isCredit ? "CREDIT_NOTE" : "INVOICE",
      invoiceNumber: invoiceNumber.trim(),
      issueDate,
      dueDate: isoDate(firstTag(root, "DueDate")),
      currency: (firstTag(root, "DocumentCurrencyCode") || "EUR").toUpperCase(),
      supplierOib,
      supplierName: supplierName.trim(),
      buyerOib: partyOib(customerParty),
      netAmount: roundMoney(sign * Math.abs(netAmount)),
      vatAmount: roundMoney(sign * Math.abs(vatAmount)),
      grossAmount: roundMoney(sign * Math.abs(grossAmount)),
      vatSplits,
      lines,
    },
  };
}
