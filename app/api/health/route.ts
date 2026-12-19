import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveStorageDriver } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  const storage = resolveStorageDriver() ?? "unconfigured";
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok", db: "ok", storage }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ status: "error", db: "error", storage }, { status: 503, headers: NO_STORE });
  }
}
