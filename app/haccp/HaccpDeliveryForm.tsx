"use client";

import { useMemo, useState } from "react";
import { saveDeliveryAction } from "@/app/haccp/actions";
import { HACCP_CUSTOM_SUPPLIER, resolveHaccpDeliverySupplierName } from "@/lib/haccp-rules";

export function HaccpDeliveryForm({
  locationId,
  suppliers,
}: {
  locationId: string;
  suppliers: string[];
}) {
  const hasCatalog = suppliers.length > 0;
  const [choice, setChoice] = useState(hasCatalog ? "" : HACCP_CUSTOM_SUPPLIER);
  const [customName, setCustomName] = useState("");
  const custom = !hasCatalog || choice === HACCP_CUSTOM_SUPPLIER;
  const supplierName = useMemo(
    () => resolveHaccpDeliverySupplierName(choice, customName, suppliers),
    [choice, customName, suppliers],
  );

  return (
    <form className="employee-form" action={saveDeliveryAction}>
      <input type="hidden" name="locationId" value={locationId} />
      <input type="hidden" name="supplierName" value={supplierName} />
      <label>
        Dobavljač
        {hasCatalog ? (
          <select
            required
            value={choice}
            onChange={(event) => setChoice(event.target.value)}
            aria-label="Dobavljač"
          >
            <option value="">Odaberite dobavljača</option>
            {suppliers.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
            <option value={HACCP_CUSTOM_SUPPLIER}>Drugi dobavljač (ručni unos)</option>
          </select>
        ) : null}
        {custom ? (
          <input
            required
            minLength={2}
            maxLength={120}
            value={customName}
            onChange={(event) => setCustomName(event.target.value)}
            placeholder="Naziv dobavljača"
            autoComplete="organization"
            aria-label="Naziv dobavljača"
          />
        ) : null}
      </label>
      <label>Kategorija namirnice<input name="foodCategory" required minLength={2} placeholder="npr. meso, mliječno, riba" /></label>
      <label>Temperatura prijema °C<input name="receivedTempC" inputMode="decimal" /></label>
      <label className="check"><input type="checkbox" name="packagingOk" value="1" defaultChecked /> Ambalaža ispravna</label>
      <label className="check"><input type="checkbox" name="vehicleHygieneOk" value="1" defaultChecked /> Higijena vozila u redu</label>
      <label className="check"><input type="checkbox" name="expiryChecked" value="1" defaultChecked /> Rok trajanja provjeren</label>
      <label>Odluka
        <select name="decision" defaultValue="ACCEPTED">
          <option value="ACCEPTED">Prihvaćeno</option>
          <option value="REJECTED">Odbijeno</option>
        </select>
      </label>
      <label>Korektivna mjera <span className="optional">obavezna ako je isporuka odbijena ili nesukladna</span>
        <textarea name="correctiveAction" />
      </label>
      <button className="primary" type="submit">Spremi prijem</button>
    </form>
  );
}
