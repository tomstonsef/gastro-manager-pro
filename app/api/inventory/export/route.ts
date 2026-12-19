import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { listMovements } from "@/lib/inventory";
import { MOVEMENT_KINDS, type MovementKindName } from "@/lib/inventory-rules";
import { canManageInventory } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Prijava je obavezna." }, { status: 401 });
  if (!canManageInventory(actor.role)) {
    return NextResponse.json({ error: "Nemate ovlast za izvoz skladišta." }, { status: 403 });
  }
  const kindParam = new URL(request.url).searchParams.get("kind") ?? "";
  const kind = MOVEMENT_KINDS.includes(kindParam as MovementKindName) ? kindParam as MovementKindName : undefined;
  const rows = await listMovements(actor, { kind });
  const lines = ["vrijeme,artikl,lokacija,vrsta,kolicina,dobavljac,referenca"];
  for (const row of rows) {
    lines.push([
      row.createdAt.toISOString(),
      row.item.name,
      row.location.name,
      row.kind,
      Number(row.quantity).toString(),
      row.supplier?.name ?? "",
      row.reference ?? "",
    ].map((value) => `"${value.replaceAll("\"", "\"\"")}"`).join(","));
  }
  return new NextResponse(`\uFEFF${lines.join("\n")}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename=\"promet-skladista.csv\"",
      "Cache-Control": "no-store",
    },
  });
}
