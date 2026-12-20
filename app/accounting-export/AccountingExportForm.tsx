"use client";

import { useMemo, useState } from "react";
import { ACCOUNTING_SECTION_LABELS, ACCOUNTING_SECTIONS, type AccountingSectionFlags } from "@/lib/accounting-export-rules";

export function AccountingExportForm({
  year,
  month,
  locationId,
  locations,
  preview,
}: {
  year: number;
  month: number;
  locationId: string;
  locations: { id: string; name: string }[];
  preview: {
    attendanceEmployees: number;
    pendingLeave: number;
    approvedLeave: number;
    slinavci: number;
    documents: number;
    receipts: number;
  };
}) {
  const [sections, setSections] = useState<AccountingSectionFlags>({
    attendance: true,
    summary: true,
    leave: true,
    documents: true,
  });
  const href = useMemo(() => {
    const params = new URLSearchParams({
      year: String(year),
      month: String(month),
      attendance: sections.attendance ? "1" : "0",
      summary: sections.summary ? "1" : "0",
      leave: sections.leave ? "1" : "0",
      documents: sections.documents ? "1" : "0",
    });
    if (locationId) params.set("locationId", locationId);
    return `/api/accounting-export?${params.toString()}`;
  }, [year, month, locationId, sections]);

  return (
    <div className="stack">
      <form className="inline-form" method="get">
        <label>Godina <input name="year" type="number" min={2000} max={2100} defaultValue={year} /></label>
        <label>Mjesec <input name="month" type="number" min={1} max={12} defaultValue={month} /></label>
        <select name="locationId" defaultValue={locationId}>
          <option value="">Sve lokacije</option>
          {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
        </select>
        <button className="primary" type="submit">Osvježi pregled</button>
      </form>
      <div className="leave-balance">
        <div className="stat"><span>EVIDENCIJE</span><strong>{preview.attendanceEmployees}</strong><small>Zaposlenici bez vlasničkih računa</small></div>
        <div className="stat"><span>NA ČEKANJU</span><strong>{preview.pendingLeave}</strong><small>Neodobreni zahtjevi u mjesecu</small></div>
        <div className="stat"><span>ODOBRENO</span><strong>{preview.approvedLeave}</strong><small>Zahtjevi i doznake</small></div>
        <div className="stat"><span>DOKUMENTI</span><strong>{preview.slinavci + preview.documents + preview.receipts}</strong><small>Računi (izvan e-Računa), primke i ostali dokumenti</small></div>
      </div>
      {preview.pendingLeave > 0 ? <p className="form-error">U odabranom mjesecu još ima {preview.pendingLeave} neodobrenih zahtjeva.</p> : null}
      <div className="accounting-check">
        {ACCOUNTING_SECTIONS.map((section) => (
          <label className="check" key={section}>
            <input
              type="checkbox"
              checked={sections[section]}
              onChange={(event) => setSections((current) => ({ ...current, [section]: event.target.checked }))}
            />
            {ACCOUNTING_SECTION_LABELS[section]}
          </label>
        ))}
      </div>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a className="primary setup-link" href={href}>Preuzmi ZIP paket</a>
    </div>
  );
}
