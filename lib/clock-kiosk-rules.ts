export const KIOSK_SQL = "prisma/manual/20261229220000_kiosk_clock.sql";
export const CLOCK_PIN_MAX_ATTEMPTS = 5;
export const CLOCK_PIN_LOCKOUT_MS = 15 * 60 * 1000;
export const CLOCK_PIN_IP_MAX = 20;
export const CLOCK_PIN_IP_WINDOW_MS = 15 * 60 * 1000;

export function clockConfirmation(kind: "IN" | "OUT", timeLabel: string): string {
  return kind === "IN" ? `Prijavljen u ${timeLabel}` : `Odjavljen u ${timeLabel}`;
}

export function nextClockKind(hasOpenClock: boolean): "IN" | "OUT" {
  return hasOpenClock ? "OUT" : "IN";
}

export function pinAttemptAllowed(failed: number, lockedUntil: Date | null, now: Date): boolean {
  if (lockedUntil && lockedUntil.getTime() > now.getTime()) return false;
  return failed < CLOCK_PIN_MAX_ATTEMPTS;
}

// Company-wide cap on failed PIN attempts. A 4-digit PIN has 10,000 values, so this
// bounds guessing even when the attacker rotates IP addresses.
export const CLOCK_PIN_COMPANY_MAX = 60;

// Applies one keypad press to the PIN being typed. "⌫" deletes one digit, "C" clears,
// "OK" submits (handled by the caller) and never changes the PIN here.
export function pinAfterKey(pin: string, key: string): string {
  if (key === "C") return "";
  if (key === "⌫") return pin.slice(0, -1);
  if (!/^\d$/.test(key)) return pin;
  return pin.length >= 6 ? pin : pin + key;
}
