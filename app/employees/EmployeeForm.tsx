"use client";

import { useMemo, useState, type FormEvent } from "react";
import { saveEmployeeAction } from "@/app/employees/actions";
import { CONTRACT_LABELS, STATUS_LABELS, contractTypes, membershipStates } from "@/lib/employee-input";
import { ROLE_LABELS } from "@/lib/roles";
import type { UserRole } from "@prisma/client";

export function EmployeeForm({
  userId,
  values,
  locations,
  roles,
  showSalary,
  saved,
}: {
  userId?: string;
  values: {
    fullName: string;
    email: string;
    phone: string;
    jobTitle: string;
    oib: string;
    dateOfBirth: string;
    locationId: string;
    locationIds: string[];
    role: UserRole;
    contractType: string;
    startedOn: string;
    endedOn: string;
    salary: string;
    status: "ACTIVE" | "SUSPENDED" | "ARCHIVED";
  };
  locations: { id: string; name: string }[];
  roles: UserRole[];
  showSalary: boolean;
  saved?: boolean;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const initialIds = values.locationIds.length > 0 ? values.locationIds : values.locationId ? [values.locationId] : [];
  const [selectedIds, setSelectedIds] = useState<string[]>(initialIds);
  const allSelected = locations.length > 0 && locations.every((location) => selectedIds.includes(location.id));
  const primaryId = selectedIds[0] ?? "";
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  function toggleLocation(locationId: string) {
    setSelectedIds((current) => (current.includes(locationId) ? current.filter((id) => id !== locationId) : [...current, locationId]));
  }

  function toggleAll() {
    setSelectedIds(allSelected ? [] : locations.map((location) => location.id));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedIds.length === 0) {
      setError("Odaberite barem jednu lokaciju.");
      return;
    }
    setBusy(true);
    setError("");
    const result = await saveEmployeeAction(new FormData(event.currentTarget));
    if (result?.error) {
      setError(result.error);
      setBusy(false);
    }
  }

  return (
    <form className="employee-form" onSubmit={onSubmit}>
      {userId ? <input type="hidden" name="userId" value={userId} /> : null}
      <label>
        Ime i prezime
        <input name="fullName" required minLength={2} maxLength={100} defaultValue={values.fullName} />
      </label>
      <label>
        E-mail <span className="optional">neobavezno</span>
        <input name="email" type="email" maxLength={200} defaultValue={values.email} />
      </label>
      <label>
        Telefon <span className="optional">neobavezno</span>
        <input name="phone" maxLength={30} defaultValue={values.phone} />
      </label>
      <label>
        Radno mjesto <span className="optional">neobavezno</span>
        <input name="jobTitle" maxLength={80} defaultValue={values.jobTitle} />
      </label>
      <label>
        OIB <span className="optional">neobavezno, 11 znamenki — lozinka za preuzimanje dokumenata</span>
        <input name="oib" inputMode="numeric" maxLength={11} pattern="(|[0-9]{11})" defaultValue={values.oib} placeholder="11 znamenki" />
      </label>
      <label>
        Datum rođenja <span className="optional">neobavezno, samo za provjeru rada maloljetnika</span>
        <input name="dateOfBirth" type="date" defaultValue={values.dateOfBirth} />
      </label>
      <fieldset className="location-assign">
        <legend>Lokacije rada</legend>
        <p className="pin-hint">Zaposlenik može biti dodijeljen na jedan ili više objekata.</p>
        <label className="location-all">
          <input type="checkbox" checked={allSelected} onChange={toggleAll} />
          Svi objekti
        </label>
        <div className="location-chips" role="group" aria-label="Odabir lokacija">
          {locations.map((location) => {
            const checked = selectedSet.has(location.id);
            return (
              <label key={location.id} className={checked ? "location-chip is-on" : "location-chip"}>
                <input
                  type="checkbox"
                  name="locationIds"
                  value={location.id}
                  checked={checked}
                  onChange={() => toggleLocation(location.id)}
                />
                {location.name}
              </label>
            );
          })}
        </div>
        <input type="hidden" name="locationId" value={primaryId} />
      </fieldset>
      <label>
        Ovlast
        <select name="role" required defaultValue={values.role}>
          {roles.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Vrsta ugovora <span className="optional">neobavezno</span>
        <select name="contractType" defaultValue={values.contractType}>
          <option value="">Nije odabrano</option>
          {contractTypes.map((type) => (
            <option key={type} value={type}>
              {CONTRACT_LABELS[type]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Datum početka rada <span className="optional">neobavezno</span>
        <input name="startedOn" type="date" defaultValue={values.startedOn} />
      </label>
      <label>
        Datum završetka rada <span className="optional">neobavezno</span>
        <input name="endedOn" type="date" defaultValue={values.endedOn} />
      </label>
      {showSalary ? (
        <label>
          Plaća (EUR) <span className="optional">neobavezno, vidljivo vlasniku i administratoru</span>
          <input name="salary" inputMode="decimal" defaultValue={values.salary} placeholder="npr. 1200,00" />
        </label>
      ) : (
        <input type="hidden" name="salary" value="" />
      )}
      <label>
        Radni status
        <select name="status" defaultValue={values.status}>
          {membershipStates.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </label>
      <label>
        {userId ? "Novi PIN" : "PIN"} {userId ? <span className="optional">prazno zadržava postojeći</span> : null}
        <input
          name="pin"
          inputMode="numeric"
          autoComplete="off"
          minLength={userId ? undefined : 4}
          maxLength={6}
          pattern={userId ? "(|[0-9]{4,6})" : "[0-9]{4,6}"}
          required={!userId}
          placeholder="4 do 6 znamenki"
        />
      </label>
      <p className="pin-hint">PIN se sprema samo kao kriptografski sažetak. Nakon promjene PIN-a zaključavanje se resetira.</p>
      {saved ? <div className="form-ok">Podaci su spremljeni.</div> : null}
      {error ? <div className="form-error">{error}</div> : null}
      <button className="primary setup-submit" disabled={busy || locations.length === 0 || selectedIds.length === 0}>
        {busy ? "Spremam…" : userId ? "Spremi zaposlenika" : "Dodaj zaposlenika"}
      </button>
    </form>
  );
}
