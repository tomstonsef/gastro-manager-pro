"use client";

import { useMemo, useState } from "react";
import { saveTempsAction } from "@/app/haccp/actions";
import { formatTempRange, isOutOfRange, parseTempC } from "@/lib/haccp-rules";

type Device = {
  id: string;
  name: string;
  minTempC: number | null;
  maxTempC: number | null;
  existing: { temperatureC: number; correctiveAction: string | null } | null;
};

export function HaccpTempForm({
  locationId,
  logDate,
  slot,
  devices,
  locked,
}: {
  locationId: string;
  logDate: string;
  slot: string;
  devices: Device[];
  locked: boolean;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(devices.map((device) => [device.id, device.existing ? String(device.existing.temperatureC) : ""])),
  );
  const alerts = useMemo(() => {
    const next: Record<string, boolean> = {};
    for (const device of devices) {
      const temp = parseTempC(values[device.id] ?? "");
      next[device.id] = temp !== null && isOutOfRange(temp, device.minTempC, device.maxTempC);
    }
    return next;
  }, [devices, values]);

  if (devices.length === 0) {
    return <p className="empty-note">Nema aktivnih uređaja na ovoj lokaciji. Voditelj ih dodaje u kartici Uređaji.</p>;
  }

  return (
    <form className="haccp-temp-form" action={saveTempsAction}>
      <input type="hidden" name="locationId" value={locationId} />
      <input type="hidden" name="logDate" value={logDate} />
      <input type="hidden" name="slot" value={slot} />
      {devices.map((device) => (
        <article className={alerts[device.id] ? "haccp-device is-alert" : "haccp-device"} key={device.id}>
          <input type="hidden" name="equipmentId" value={device.id} />
          <div>
            <strong>{device.name}</strong>
            <span>{formatTempRange(device.minTempC, device.maxTempC)}</span>
          </div>
          <label>
            °C
            <input
              name={`temp-${device.id}`}
              inputMode="decimal"
              value={values[device.id] ?? ""}
              disabled={locked}
              onChange={(event) => setValues((current) => ({ ...current, [device.id]: event.target.value }))}
              placeholder="npr. 3,5"
            />
          </label>
          {alerts[device.id] ? (
            <label className="haccp-corrective">
              Korektivna mjera
              <input
                name={`corrective-${device.id}`}
                required
                minLength={3}
                disabled={locked}
                defaultValue={device.existing?.correctiveAction ?? ""}
                placeholder="Što je učinjeno"
              />
            </label>
          ) : (
            <input type="hidden" name={`corrective-${device.id}`} value={device.existing?.correctiveAction ?? ""} />
          )}
        </article>
      ))}
      {locked ? <p className="empty-note">Povijesni unos može mijenjati samo vlasnik ili voditelj.</p> : (
        <button className="primary" type="submit">Spremi temperature</button>
      )}
    </form>
  );
}
