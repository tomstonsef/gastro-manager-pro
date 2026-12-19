import Link from "next/link";
import { DOCUMENT_LABELS, expiryState, formatHrDate, RESTRICTED_DOCUMENT_LABEL } from "@/lib/ops-rules";
import type { DocumentCategory } from "@prisma/client";

export type EmployeeDocumentItem = {
  id: string;
  title: string;
  category: DocumentCategory;
  createdAt: Date;
  expiresOn: Date | null;
  storagePath: string | null;
  restrictedToOwnerManager: boolean;
};

function formatUploadDate(value: Date) {
  return new Intl.DateTimeFormat("hr-HR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Zagreb" }).format(value);
}

function expiryBadge(expiresOn: Date | null, now: Date) {
  const state = expiryState(expiresOn, now);
  if (state === "expired") return { className: "tag bad", text: "Isteklo" };
  if (state === "soon") return { className: "tag warn", text: "Uskoro istječe" };
  if (expiresOn) return { className: "tag ready", text: formatHrDate(expiresOn) };
  return { className: "tag", text: "Bez roka" };
}

function DocumentLinks({ document }: { document: EmployeeDocumentItem }) {
  return (
    <span className="employee-doc-links">
      {document.storagePath ? <a href={`/api/documents/${document.id}`}>Preuzmi</a> : <span className="empty-note">Nema datoteke</span>}
      <Link href={`/documents/${document.id}`}>Detalji</Link>
    </span>
  );
}

export function EmployeeDocuments({
  sanitary,
  evidencija,
  other,
}: {
  sanitary: EmployeeDocumentItem[];
  evidencija: EmployeeDocumentItem[];
  other: EmployeeDocumentItem[];
}) {
  const now = new Date();
  return (
    <section className="employee-docs">
      <div className="employee-docs-head">
        <h2>Dokumenti radnika</h2>
        <p>Svi dokumenti vezani uz ovog zaposlenika, na jednom mjestu.</p>
      </div>

      {sanitary.length > 0 ? (
        <div className="employee-sanitary-files">
          {sanitary.map((document) => (
            <div className="employee-doc-row" key={document.id}>
              <div>
                <strong>{document.title}</strong>
                <span>Učitano {formatUploadDate(document.createdAt)}</span>
              </div>
              <DocumentLinks document={document} />
            </div>
          ))}
        </div>
      ) : null}

      <div className="evidencija-block">
        <h3>Evidencija radnog vremena (Excel)</h3>
        <p>Excel evidencije radnog vremena vezane uz ovog radnika.</p>
        {evidencija.length === 0 ? (
          <p className="empty-note">Još nema učitane evidencije radnog vremena.</p>
        ) : (
          <div className="employee-doc-list">
            {evidencija.map((document) => (
              <div className="employee-doc-row" key={document.id}>
                <div>
                  <strong>{document.title}</strong>
                  {document.restrictedToOwnerManager ? <span className="tag">{RESTRICTED_DOCUMENT_LABEL}</span> : null}
                  <span>Učitano {formatUploadDate(document.createdAt)}</span>
                </div>
                <DocumentLinks document={document} />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="employee-other-docs">
        <h3>Svi ostali dokumenti radnika</h3>
        {other.length === 0 ? (
          <p className="empty-note">Nema ostalih dokumenata za ovog radnika.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Naziv</th>
                  <th>Kategorija</th>
                  <th>Rok</th>
                  <th>Datoteka</th>
                </tr>
              </thead>
              <tbody>
                {other.map((document) => {
                  const badge = expiryBadge(document.expiresOn, now);
                  return (
                    <tr key={document.id}>
                      <td>
                        <Link href={`/documents/${document.id}`}>{document.title}</Link>
                        {document.restrictedToOwnerManager ? <span className="tag">{RESTRICTED_DOCUMENT_LABEL}</span> : null}
                      </td>
                      <td>{DOCUMENT_LABELS[document.category]}</td>
                      <td><span className={badge.className}>{badge.text}</span></td>
                      <td><DocumentLinks document={document} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
