import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { listTimeEntries } from "@/lib/ops";
import { addIsoDays, minutesBetween, zagrebTime } from "@/lib/ops-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401 });
  const url = new URL(request.url);
  const fromIso = url.searchParams.get("from") ?? "";
  const toIso = url.searchParams.get("to") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromIso) || !/^\d{4}-\d{2}-\d{2}$/.test(toIso)) {
    return NextResponse.json({ error: "Raspon datuma nije ispravan." }, { status: 400 });
  }
  const entries = await listTimeEntries(actor, new Date(`${fromIso}T00:00:00.000Z`), new Date(`${addIsoDays(toIso, 1)}T00:00:00.000Z`));
  const lines = ["zaposlenik,lokacija,vrsta,dolazak,odlazak,minute"];
  for (const entry of entries) {
    const minutes = entry.endedAt ? minutesBetween(entry.startedAt, entry.endedAt) : "";
    lines.push([entry.user.fullName, entry.location.name, entry.kind, zagrebTime(entry.startedAt), entry.endedAt ? zagrebTime(entry.endedAt) : "", String(minutes)].map(csv).join(","));
  }
  return new NextResponse(`\uFEFF${lines.join("\n")}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sati-${fromIso}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

function csv(value: string) {
  return `"${value.replaceAll("\"", "\"\"")}"`;
}
