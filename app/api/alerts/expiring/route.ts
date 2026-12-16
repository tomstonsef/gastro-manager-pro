import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { listExpiryAlerts } from "@/lib/ops";
import { canManageEmployees } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Nemate ovlast za upozorenja." }, { status: 403 });
  const raw = Number(new URL(request.url).searchParams.get("days") ?? "30");
  const days = Number.isInteger(raw) && raw >= 1 && raw <= 365 ? raw : 30;
  const alerts = await listExpiryAlerts(actor, days);
  return NextResponse.json({ days, alerts });
}
