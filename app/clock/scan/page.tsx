import { ClockScanForm } from "@/app/clock/scan/ClockScanForm";
import { StatusCard } from "@/components/StatusCard";
import { clockEncryptionKey } from "@/lib/clock-crypto";

export const dynamic = "force-dynamic";

export default async function ClockScanPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const query = await searchParams;
  if (!clockEncryptionKey()) {
    return <StatusCard eyebrow="PRIJAVA" title="Sustav nije spreman." body="Prijava trenutno nije dostupna." />;
  }
  if (!query.t) {
    return <StatusCard eyebrow="PRIJAVA" title="Nedostaje QR kod." body="Skenirajte kod na kiosku." />;
  }
  return <ClockScanForm token={query.t} />;
}
