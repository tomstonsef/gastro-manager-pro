"use client";

import { useMemo, useState } from "react";
import { saveReceiptAction } from "@/app/primke/actions";
import { RECEIPT_GROUPS, RECEIPT_UNITS, VAT_RATES, formatEur, lineTotals, receiptTotals } from "@/lib/primke-rules";

type LocationOption = { id: string; name: string };
type SupplierOption = { id: string; name: string; isActive: boolean };
type ItemOption = { id: string; name: string; unit: string; category: string; locationId: string };
type DocumentOption = { id: string; title: string; documentNumber: string | null };

type LineState = {
  key: string;
  itemName: string;
  inventoryItemId: string;
  category: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  vatRate: string;
};

function emptyLine(): LineState {
  return {
    key: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    itemName: "",
    inventoryItemId: "",
    category: "",
    quantity: "",
    unit: "kg",
    unitPrice: "",
    vatRate: "25",
  };
}

function parseLoose(value: string): number {
  const numeric = Number(value.trim().replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(numeric) ? numeric : 0;
}

export function PrimkeForm({
  today,
  locations,
  suppliers,
  items,
  documents,
  defaultLocationId,
  receipt,
}: {
  today: string;
  locations: LocationOption[];
  suppliers: SupplierOption[];
  items: ItemOption[];
  documents: DocumentOption[];
  defaultLocationId: string;
  receipt?: {
    id: string;
    locationId: string;
    supplierId: string | null;
    supplierName: string | null;
    receiptDate: string;
    invoiceNumber: string | null;
    invoiceDate: string;
    notes: string | null;
    documentId: string | null;
    items: Array<{
      itemName: string;
      inventoryItemId: string | null;
      category: string | null;
      quantity: string;
      unit: string;
      unitPrice: string;
      vatRate: string;
    }>;
  };
}) {
  const [locationId, setLocationId] = useState(receipt?.locationId ?? defaultLocationId);
  const [lines, setLines] = useState<LineState[]>(
    receipt?.items.length
      ? receipt.items.map((item, index) => ({
          key: `saved-${index}`,
          itemName: item.itemName,
          inventoryItemId: item.inventoryItemId ?? "",
          category: item.category ?? "",
          quantity: item.quantity.replace(".", ","),
          unit: item.unit,
          unitPrice: item.unitPrice.replace(".", ","),
          vatRate: String(Number(item.vatRate)),
        }))
      : [emptyLine()],
  );

  const locationItems = items.filter((item) => item.locationId === locationId);
  const totals = useMemo(() => {
    const computed = lines
      .map((line) => {
        const quantity = parseLoose(line.quantity);
        const unitPrice = parseLoose(line.unitPrice);
        const vatRate = parseLoose(line.vatRate);
        if (quantity <= 0) return null;
        return lineTotals(quantity, unitPrice, vatRate);
      })
      .filter((line): line is { lineNet: number; lineVat: number; lineGross: number } => line !== null);
    return receiptTotals(computed);
  }, [lines]);

  function updateLine(key: string, patch: Partial<LineState>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  function pickItem(key: string, inventoryItemId: string) {
    const item = locationItems.find((row) => row.id === inventoryItemId);
    updateLine(key, {
      inventoryItemId,
      itemName: item?.name ?? "",
      category: item?.category ?? "",
      unit: item?.unit && RECEIPT_UNITS.includes(item.unit as (typeof RECEIPT_UNITS)[number]) ? item.unit : "kg",
    });
  }

  return (
    <form className="employee-form primke-form" action={saveReceiptAction}>
      {receipt ? <input type="hidden" name="id" value={receipt.id} /> : null}
      <h2>{receipt ? "Uredi primku" : "Nova primka"}</h2>
      <p className="lead">Unesite zaprimanje robe. Na skladište ide tek nakon odobrenja vlasnika ili voditelja.</p>
      <label>Lokacija
        <select name="locationId" required value={locationId} onChange={(event) => setLocationId(event.target.value)}>
          {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
        </select>
      </label>
      <label>Dobavljač
        <select name="supplierId" defaultValue={receipt?.supplierId ?? ""}>
          <option value="">Nije odabran / slobodan unos</option>
          {suppliers.filter((supplier) => supplier.isActive || supplier.id === receipt?.supplierId).map((supplier) => (
            <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
          ))}
        </select>
      </label>
      <label>Naziv dobavljača <span className="optional">ako nije na popisu</span>
        <input name="supplierName" maxLength={120} defaultValue={receipt?.supplierId ? "" : (receipt?.supplierName ?? "")} />
      </label>
      <label>Datum primke
        <input type="date" name="receiptDate" required defaultValue={receipt?.receiptDate ?? today} />
      </label>
      <label>Broj računa / e-računa <span className="optional">neobavezno</span>
        <input name="invoiceNumber" maxLength={80} defaultValue={receipt?.invoiceNumber ?? ""} />
      </label>
      <label>Datum računa <span className="optional">neobavezno</span>
        <input type="date" name="invoiceDate" defaultValue={receipt?.invoiceDate ?? ""} />
      </label>
      <label>Dokument <span className="optional">PDF računa ili otpremnice</span>
        <select name="documentId" defaultValue={receipt?.documentId ?? ""}>
          <option value="">Nije priložen</option>
          {documents.map((document) => (
            <option key={document.id} value={document.id}>{document.title}{document.documentNumber ? ` · ${document.documentNumber}` : ""}</option>
          ))}
        </select>
      </label>
      <label>Bilješka <span className="optional">neobavezno</span>
        <textarea name="notes" maxLength={500} defaultValue={receipt?.notes ?? ""} />
      </label>

      <div className="primke-lines">
        <div className="primke-lines-head">
          <h3>Stavke</h3>
          <button className="text-button" type="button" onClick={() => setLines((current) => [...current, emptyLine()])}>Dodaj stavku</button>
        </div>
        {lines.map((line, index) => {
          const preview = lineTotals(parseLoose(line.quantity) || 0, parseLoose(line.unitPrice), parseLoose(line.vatRate) || 0);
          return (
            <fieldset className="primke-line" key={line.key}>
              <legend>Stavka {index + 1}</legend>
              <label>Skladišni artikl <span className="optional">za unos zalihe</span>
                <select name="inventoryItemId" value={line.inventoryItemId} onChange={(event) => pickItem(line.key, event.target.value)}>
                  <option value="">Nije povezan</option>
                  {locationItems.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.category}</option>)}
                </select>
              </label>
              <label>Naziv artikla
                <input name="itemName" required minLength={2} maxLength={120} value={line.itemName} onChange={(event) => updateLine(line.key, { itemName: event.target.value })} />
              </label>
              <label>Remaris grupa
                <input name="category" list="primke-groups" maxLength={80} value={line.category} onChange={(event) => updateLine(line.key, { category: event.target.value })} />
              </label>
              <div className="primke-line-grid">
                <label>Količina
                  <input name="quantity" required inputMode="decimal" value={line.quantity} onChange={(event) => updateLine(line.key, { quantity: event.target.value })} />
                </label>
                <label>JM
                  <select name="unit" value={line.unit} onChange={(event) => updateLine(line.key, { unit: event.target.value })}>
                    {RECEIPT_UNITS.map((unit) => <option key={unit}>{unit}</option>)}
                  </select>
                </label>
                <label>Cijena bez PDV-a
                  <input name="unitPrice" required inputMode="decimal" value={line.unitPrice} onChange={(event) => updateLine(line.key, { unitPrice: event.target.value })} />
                </label>
                <label>PDV %
                  <select name="vatRate" value={line.vatRate} onChange={(event) => updateLine(line.key, { vatRate: event.target.value })}>
                    {VAT_RATES.map((rate) => <option key={rate} value={rate}>{rate}</option>)}
                  </select>
                </label>
              </div>
              <p className="primke-line-total">Neto {formatEur(preview.lineNet)} · PDV {formatEur(preview.lineVat)} · Bruto {formatEur(preview.lineGross)}</p>
              {lines.length > 1 ? (
                <button className="text-button" type="button" onClick={() => setLines((current) => current.filter((row) => row.key !== line.key))}>Ukloni stavku</button>
              ) : null}
            </fieldset>
          );
        })}
        <datalist id="primke-groups">{RECEIPT_GROUPS.map((group) => <option key={group} value={group} />)}</datalist>
      </div>

      <div className="primke-totals">
        <div><span>Neto</span><strong>{formatEur(totals.totalNet)}</strong></div>
        <div><span>PDV</span><strong>{formatEur(totals.totalVat)}</strong></div>
        <div><span>Bruto</span><strong>{formatEur(totals.totalGross)}</strong></div>
      </div>

      <div className="primke-form-actions">
        <button className="primary" type="submit" name="intent" value="draft">Spremi nacrt</button>
        <button className="primary" type="submit" name="intent" value="submit">Pošalji na odobrenje</button>
      </div>
    </form>
  );
}
