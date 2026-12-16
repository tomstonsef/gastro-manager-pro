import { NextResponse } from "next/server";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError, safeErrorLog } from "@/lib/errors";
import { WoltError, woltStatus } from "@/lib/wolt";

export const NO_STORE = { "Cache-Control": "no-store" };

export function woltFailure(error: unknown) {
  if (error instanceof WoltError) {
    return NextResponse.json({ error: error.message }, { status: woltStatus(error), headers: NO_STORE });
  }
  if (isMissingRelation(error)) {
    return NextResponse.json({ error: "Wolt modul čeka migraciju baze." }, { status: 503, headers: NO_STORE });
  }
  if (isDatabaseUnavailable(error)) {
    logDatabaseError("wolt", error);
    return NextResponse.json({ error: "Baza nije dostupna." }, { status: 503, headers: NO_STORE });
  }
  if (isAuthSecretError(error)) {
    return NextResponse.json({ error: "AUTH_SECRET nije ispravan." }, { status: 500, headers: NO_STORE });
  }
  console.error("[wolt]", safeErrorLog(error));
  return NextResponse.json({ error: "Wolt modul se nije mogao obraditi." }, { status: 500, headers: NO_STORE });
}

export async function readWoltId(params: Promise<{ id: string }>) {
  const { id } = await params;
  return /^[a-z0-9]+$/i.test(id) && id.length >= 8 && id.length <= 64 ? id : null;
}
