import { access, constants } from "node:fs/promises";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { localStorageRoot, resolveStorageDriver } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

async function localStorageReady(): Promise<boolean> {
  try {
    await access(localStorageRoot(), constants.R_OK | constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export async function GET() {
  const driver = resolveStorageDriver();
  const storage = driver ?? "unconfigured";

  if (driver === "local" && !(await localStorageReady())) {
    return NextResponse.json(
      { status: "error", db: "unknown", storage: "error" },
      { status: 503, headers: NO_STORE },
    );
  }

  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok", db: "ok", storage }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ status: "error", db: "error", storage }, { status: 503, headers: NO_STORE });
  }
}
