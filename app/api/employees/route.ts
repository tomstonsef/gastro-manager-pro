import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readEmployeePayload } from "@/lib/employee-input";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError, safeErrorLog } from "@/lib/errors";
import { isSameOrigin } from "@/lib/origin";
import { canManageEmployees } from "@/lib/permissions";
import { listEmployees, saveEmployee, StaffError } from "@/lib/staff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Nemate ovlast za zaposlenike." }, { status: 403, headers: NO_STORE });
    const archived = new URL(request.url).searchParams.get("archived") === "1";
    const employees = await listEmployees(actor, archived);
    return NextResponse.json({ employees }, { headers: NO_STORE });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Zahtjev nije prihvaćen." }, { status: 403, headers: NO_STORE });
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Prijava je potrebna." }, { status: 401, headers: NO_STORE });
    const parsed = readEmployeePayload(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Provjerite unesene podatke." }, { status: 400, headers: NO_STORE });
    const id = await saveEmployee(actor, null, parsed.data);
    return NextResponse.json({ id }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return failure(error);
  }
}

function failure(error: unknown) {
  if (error instanceof StaffError) {
    const status = /ovlast|opsegu/.test(error.message) ? 403 : /nije pronađen/.test(error.message) ? 404 : 400;
    return NextResponse.json({ error: error.message }, { status, headers: NO_STORE });
  }
  if (isDatabaseUnavailable(error)) {
    logDatabaseError("employees", error);
    return NextResponse.json({ error: "Baza nije dostupna." }, { status: 503, headers: NO_STORE });
  }
  if (isAuthSecretError(error)) return NextResponse.json({ error: "AUTH_SECRET nije ispravan." }, { status: 500, headers: NO_STORE });
  console.error("[employees]", safeErrorLog(error));
  return NextResponse.json({ error: "Zaposlenici se nisu mogli obraditi." }, { status: 500, headers: NO_STORE });
}
