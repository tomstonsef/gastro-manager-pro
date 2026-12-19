import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { currentLeaveYear, listTeamLeaveBalances, loadLeaveBalance, saveLeaveBalance } from "@/lib/leave";
import { parseEntitlementDays } from "@/lib/leave-rules";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { isSameOrigin } from "@/lib/origin";
import { canManageLeave } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401, headers: NO_STORE });
    const url = new URL(request.url);
    const year = Number(url.searchParams.get("year") ?? currentLeaveYear());
    const userId = url.searchParams.get("userId") || actor.id;
    if (userId !== actor.id && !canManageLeave(actor.role)) {
      return NextResponse.json({ error: "Nemate ovlast za tuđe stanje godišnjeg." }, { status: 403, headers: NO_STORE });
    }
    if (url.searchParams.get("team") === "1") {
      if (!canManageLeave(actor.role)) {
        return NextResponse.json({ error: "Nemate ovlast za pregled tima." }, { status: 403, headers: NO_STORE });
      }
      const rows = await listTeamLeaveBalances(actor, year, url.searchParams.get("locationId") || undefined);
      return NextResponse.json({ balances: rows }, { headers: NO_STORE });
    }
    const balance = await loadLeaveBalance(actor, userId, year);
    return NextResponse.json({ balance }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("leave-balance", error);
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401, headers: NO_STORE });
    if (!canManageLeave(actor.role)) {
      return NextResponse.json({ error: "Nemate ovlast za izmjenu stanja godišnjeg." }, { status: 403, headers: NO_STORE });
    }
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Provjerite unesene podatke." }, { status: 400, headers: NO_STORE });
    const entitlementDays = parseEntitlementDays((body as { entitlementDays?: unknown }).entitlementDays);
    const carryoverDays = parseEntitlementDays((body as { carryoverDays?: unknown }).carryoverDays);
    const year = Number((body as { year?: unknown }).year);
    const userId = String((body as { userId?: unknown }).userId ?? "");
    if (entitlementDays === null || carryoverDays === null || !userId || !Number.isInteger(year)) {
      return NextResponse.json({ error: "Stanje godišnjeg nije ispravno." }, { status: 400, headers: NO_STORE });
    }
    await saveLeaveBalance(actor, { userId, year, entitlementDays, carryoverDays });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("leave-balance", error);
  }
}
