import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  deleteDelivery,
  deleteEquipment,
  deleteTempLog,
  HaccpError,
  listChecklistRuns,
  listDeliveries,
  listEquipment,
  listTempLogs,
  saveChecklistRun,
  saveChecklistTemplate,
  saveDelivery,
  saveEquipment,
  saveTempLogs,
} from "@/lib/haccp";
import { currentMonthRange } from "@/lib/haccp-rules";
import { moduleFailure, NO_STORE } from "@/lib/module-http";
import { zagrebDay } from "@/lib/ops-rules";
import { isSameOrigin } from "@/lib/origin";
import { canLogHaccp, canManageHaccp } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    if (!canLogHaccp(actor.role)) return NextResponse.json({ error: "Nemate ovlast za HACCP evidenciju." }, { status: 403, headers: NO_STORE });
    const url = new URL(request.url);
    const today = zagrebDay(new Date());
    const month = currentMonthRange(today);
    const from = url.searchParams.get("from") || month.from;
    const to = url.searchParams.get("to") || month.to;
    const locationId = url.searchParams.get("locationId") || undefined;
    const [equipment, temps, deliveries, checklists] = await Promise.all([
      listEquipment(actor, locationId),
      listTempLogs(actor, { locationId, from, to }),
      listDeliveries(actor, { locationId, from, to }),
      listChecklistRuns(actor, { locationId, from, to }),
    ]);
    return NextResponse.json({ equipment, temps, deliveries, checklists }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("haccp", error);
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    if (!canLogHaccp(actor.role)) return NextResponse.json({ error: "Nemate ovlast za HACCP evidenciju." }, { status: 403, headers: NO_STORE });
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Provjerite unesene podatke." }, { status: 400, headers: NO_STORE });
    const action = String((body as { action?: unknown }).action ?? "");
    if (action === "equipment" || action === "checklist-template") {
      if (!canManageHaccp(actor.role)) {
        return NextResponse.json({ error: "Nemate ovlast za upravljanje HACCP postavkama." }, { status: 403, headers: NO_STORE });
      }
    }
    if (action === "equipment") {
      const saved = await saveEquipment(actor, body as Parameters<typeof saveEquipment>[1]);
      return NextResponse.json({ id: saved.id }, { status: 201, headers: NO_STORE });
    }
    if (action === "temps") {
      const saved = await saveTempLogs(actor, body as Parameters<typeof saveTempLogs>[1]);
      return NextResponse.json({ count: saved.length }, { status: 201, headers: NO_STORE });
    }
    if (action === "delivery") {
      const saved = await saveDelivery(actor, body as Parameters<typeof saveDelivery>[1]);
      return NextResponse.json({ id: saved.id }, { status: 201, headers: NO_STORE });
    }
    if (action === "checklist-template") {
      const saved = await saveChecklistTemplate(actor, body as Parameters<typeof saveChecklistTemplate>[1]);
      return NextResponse.json({ id: saved.id }, { status: 201, headers: NO_STORE });
    }
    if (action === "checklist-run") {
      const saved = await saveChecklistRun(actor, body as Parameters<typeof saveChecklistRun>[1]);
      return NextResponse.json({ id: saved.id }, { status: 201, headers: NO_STORE });
    }
    throw new HaccpError("Nepoznata HACCP radnja.");
  } catch (error) {
    return moduleFailure("haccp", error);
  }
}

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    if (!canManageHaccp(actor.role)) {
      return NextResponse.json({ error: "Nemate ovlast za brisanje HACCP unosa." }, { status: 403, headers: NO_STORE });
    }
    const url = new URL(request.url);
    const kind = url.searchParams.get("kind") ?? "";
    const id = url.searchParams.get("id") ?? "";
    if (!id) return NextResponse.json({ error: "Nedostaje identifikator." }, { status: 400, headers: NO_STORE });
    if (kind === "equipment") await deleteEquipment(actor, id);
    else if (kind === "temp") await deleteTempLog(actor, id);
    else if (kind === "delivery") await deleteDelivery(actor, id);
    else return NextResponse.json({ error: "Vrsta brisanja nije ispravna." }, { status: 400, headers: NO_STORE });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return moduleFailure("haccp", error);
  }
}
