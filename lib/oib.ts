/** Croatian OIB: 11 digits with ISO 7064, MOD 11,10 check digit. */

export function oibCheckDigit(digits10: string): string | null {
  if (!/^\d{10}$/.test(digits10)) return null;
  let remainder = 10;
  for (const char of digits10) {
    remainder = (remainder + Number(char)) % 10;
    if (remainder === 0) remainder = 10;
    remainder = (remainder * 2) % 11;
  }
  const control = 11 - remainder;
  return String(control === 10 ? 0 : control);
}

export function isValidOib(value: string): boolean {
  if (!/^\d{11}$/.test(value)) return false;
  return oibCheckDigit(value.slice(0, 10)) === value[10];
}

/** Empty is allowed; a present value must be a valid 11-digit OIB. */
export function isOptionalOib(value: string): boolean {
  return value === "" || isValidOib(value);
}

export function normalizeOib(value: string): string {
  return value.trim();
}
