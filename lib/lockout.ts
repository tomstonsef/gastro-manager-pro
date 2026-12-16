export const PIN_MAX_ATTEMPTS = 5;
export const PIN_LOCKOUT_MS = 15 * 60 * 1000;
export const PIN_IP_WINDOW_MS = 15 * 60 * 1000;
export const PIN_IP_MAX_FAILURES = 60;
export const SETUP_IP_WINDOW_MS = 60 * 60 * 1000;
export const SETUP_IP_MAX_ATTEMPTS = 5;
export const IDLE_TIMEOUT_MS = 8 * 60 * 60 * 1000;
export const ACTIVITY_TOUCH_MS = 5 * 60 * 1000;
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const ATTEMPT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export type LockoutDecision =
  | { action: "reject"; retryAt: Date }
  | { action: "allow"; resetCounter: boolean };

export function decideLockout(input: {
  failedAttempts: number;
  lockedUntil: Date | null;
  now: Date;
}): LockoutDecision {
  if (input.lockedUntil && input.lockedUntil.getTime() > input.now.getTime()) {
    return { action: "reject", retryAt: input.lockedUntil };
  }
  if (input.lockedUntil && input.lockedUntil.getTime() <= input.now.getTime()) {
    return { action: "allow", resetCounter: true };
  }
  if (input.failedAttempts >= PIN_MAX_ATTEMPTS) {
    return { action: "reject", retryAt: new Date(input.now.getTime() + PIN_LOCKOUT_MS) };
  }
  return { action: "allow", resetCounter: false };
}

export function shouldLockAfterFailure(failedAttempts: number): boolean {
  return failedAttempts >= PIN_MAX_ATTEMPTS;
}
