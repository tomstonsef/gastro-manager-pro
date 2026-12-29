import { KioskBoard } from "@/app/kiosk/KioskBoard";
import { StatusCard } from "@/components/StatusCard";
import { clockEncryptionKey } from "@/lib/clock-crypto";
import { readKioskDevice } from "@/lib/clock-kiosk";
import { KIOSK_SQL } from "@/lib/clock-kiosk-rules";
import { isMissingRelation } from "@/lib/errors";

export const dynamic = "force-dynamic";

export default async function KioskPage() {
  if (!clockEncryptionKey()) {
    return <StatusCard eyebrow="KIOSK" title="Nedostaje ključ enkripcije." body="Vlasnik mora u Vercel dodati CLOCK_ENCRYPTION_KEY (32 bajta, base64 ili 64 hex znaka). Ključ se ne sprema u kod." />;
  }
  try {
    const device = await readKioskDevice();
    if (!device) {
      return <StatusCard eyebrow="KIOSK" title="Kiosk nije aktiviran." body="Vlasnik ili voditelj aktivira tablet na stranici Prijava smjene i otvara dobivenu poveznicu na tabletu." />;
    }
    return <KioskBoard locationName={device.location.name} />;
  } catch (error) {
    if (isMissingRelation(error)) {
      return <StatusCard eyebrow="MIGRACIJA" title="Kiosk čeka bazu." body={`Primijenite ${KIOSK_SQL} u Supabase SQL editoru.`} />;
    }
    throw error;
  }
}
