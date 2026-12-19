export const LOGIN_FAILED_MESSAGE = "Prijava nije uspjela. Provjerite podatke i PIN.";

export function normalizeLoginIdentifier(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function loginIdentifierIsEmail(value: string): boolean {
  return value.includes("@");
}
