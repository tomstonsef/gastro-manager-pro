import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ClockCryptoError } from "@/lib/clock-crypto";
import { buildClockMonthPdf, ClockKioskError } from "@/lib/clock-kiosk";
import { moduleFailure, NO_STORE } from "@/lib/module-http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401, headers: NO_STORE });
    const url = new URL(request.url);
    const userId = url.searchParams.get("userId") ?? "";
    const year = Number(url.searchParams.get("year"));
    const month = Number(url.searchParams.get("month"));
    if (!userId || !Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
      return NextResponse.json({ error: "Odaberite zaposlenika i mjesec." }, { status: 400, headers: NO_STORE });
    }
    const packed = await buildClockMonthPdf(actor, userId, year, month);
    return new NextResponse(new Uint8Array(packed.bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${packed.fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof ClockKioskError || error instanceof ClockCryptoError) {
      return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE });
    }
    return moduleFailure("clock-pdf", error);
  }
}
