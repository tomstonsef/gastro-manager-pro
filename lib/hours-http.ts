import "server-only";
import { NextResponse } from "next/server";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError, safeErrorLog } from "@/lib/errors";
import { HoursError } from "@/lib/hours";
import { isSameOrigin } from "@/lib/origin";

const NO_STORE = { "Cache-Control": "no-store" };

export function hoursJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export function isCurrentUser(value: CurrentUser | NextResponse): value is CurrentUser {
  return !(value instanceof NextResponse);
}

export async function hoursActor(): Promise<CurrentUser | NextResponse> {
  try {
    const user = await getCurrentUser();
    if (!user) return hoursJson({ error: "Prijava je potrebna." }, 401);
    return user;
  } catch (error) {
    return hoursFailure(error);
  }
}

export async function beginHoursWrite(request: Request): Promise<CurrentUser | NextResponse> {
  if (!isSameOrigin(request)) return hoursJson({ error: "Zahtjev nije prihvaćen." }, 403);
  return hoursActor();
}

export function hoursFailure(error: unknown) {
  if (error instanceof HoursError) return hoursJson({ error: error.message }, error.status);
  if (isDatabaseUnavailable(error)) {
    logDatabaseError("hours", error);
    return hoursJson({ error: "Baza nije dostupna." }, 503);
  }
  if (isMissingRelation(error)) {
    logDatabaseError("hours", error);
    return hoursJson(
      { error: "Evidencija sati još nije uključena u bazi. Pokrenite migraciju radnih sati." },
      503,
    );
  }
  if (isAuthSecretError(error)) return hoursJson({ error: "AUTH_SECRET nije ispravan." }, 500);
  console.error("[hours]", safeErrorLog(error));
  return hoursJson({ error: "Evidencija se nije mogla obraditi." }, 500);
}
