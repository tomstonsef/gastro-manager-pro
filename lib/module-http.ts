import { NextResponse } from "next/server";
import { isAuthSecretError, isDatabaseUnavailable, isMissingRelation, logDatabaseError, safeErrorLog } from "@/lib/errors";
import { AccountingError } from "@/lib/accounting-export";
import { ComplianceError } from "@/lib/compliance";
import { HaccpError } from "@/lib/haccp";
import { LeaveError } from "@/lib/leave";
import { SupplierSpendingError } from "@/lib/supplier-spending";
import { WeeklyResultError } from "@/lib/weekly-result";
import { WoltFinanceError } from "@/lib/wolt-finance";
import { FoodCostError } from "@/lib/food-cost";
import { Phase2Error } from "@/lib/phase2";
import { Phase3Error } from "@/lib/phase3";
import { ClockKioskError } from "@/lib/clock-kiosk";
import { ClockCryptoError } from "@/lib/clock-crypto";

const NO_STORE = { "Cache-Control": "no-store" };

export function moduleFailure(scope: string, error: unknown) {
  if (error instanceof HaccpError || error instanceof ComplianceError || error instanceof LeaveError || error instanceof AccountingError || error instanceof SupplierSpendingError || error instanceof WoltFinanceError || error instanceof WeeklyResultError || error instanceof FoodCostError || error instanceof Phase2Error || error instanceof Phase3Error || error instanceof ClockKioskError || error instanceof ClockCryptoError) {
    const status = /nije pronađen|nije pronađena/.test(error.message)
      ? 404
      : /ovlast|opsegu|Povijesne/.test(error.message)
        ? 403
        : 400;
    return NextResponse.json({ error: error.message }, { status, headers: NO_STORE });
  }
  if (isMissingRelation(error)) {
    return NextResponse.json({ error: "Modul još nije u bazi. Primijenite migraciju." }, { status: 503, headers: NO_STORE });
  }
  if (isDatabaseUnavailable(error)) {
    logDatabaseError(scope, error);
    return NextResponse.json({ error: "Baza nije dostupna." }, { status: 503, headers: NO_STORE });
  }
  if (isAuthSecretError(error)) {
    return NextResponse.json({ error: "AUTH_SECRET nije ispravan." }, { status: 500, headers: NO_STORE });
  }
  console.error(`[${scope}]`, safeErrorLog(error));
  return NextResponse.json({ error: "Zahtjev nije obrađen." }, { status: 500, headers: NO_STORE });
}

export { NO_STORE };
