import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const CLOCK_ENCRYPTION_ENV = "CLOCK_ENCRYPTION_KEY";
export const CLOCK_QR_TTL_MS = 30_000;
export const CLOCK_KIOSK_COOKIE = "gmp_kiosk";

export class ClockCryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClockCryptoError";
  }
}

export function clockEncryptionKey(): Buffer | null {
  const raw = process.env.CLOCK_ENCRYPTION_KEY?.trim() ?? "";
  if (!raw) return null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  try {
    const decoded = Buffer.from(raw, "base64");
    if (decoded.length === 32) return decoded;
  } catch {
    return null;
  }
  return null;
}

export function requireClockKey(): Buffer {
  const key = clockEncryptionKey();
  if (!key) throw new ClockCryptoError("CLOCK_ENCRYPTION_KEY nije postavljen ili nije 32 bajta.");
  return key;
}

export function hmacIndex(key: Buffer, value: string): string {
  return createHmac("sha256", key).update(value).digest("hex");
}

export function hashSecret(value: string): string {
  return createHmac("sha256", "zap-kiosk-token").update(value).digest("hex");
}

export type ClockPayload = {
  userId: string;
  locationId: string;
  deviceId: string | null;
  kind: "IN" | "OUT";
  occurredAt: string;
  startedAt: string | null;
  endedAt: string | null;
  note: string | null;
  source: "KIOSK_PIN" | "PHONE_QR" | "CORRECTION";
};

export function encryptClockPayload(payload: ClockPayload, key = requireClockKey()): { cipher: string; iv: string; tag: string } {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return {
    cipher: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptClockPayload(input: { cipher: string; iv: string; tag: string }, key = requireClockKey()): ClockPayload {
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(input.iv, "base64"));
  decipher.setAuthTag(Buffer.from(input.tag, "base64"));
  const plain = Buffer.concat([decipher.update(Buffer.from(input.cipher, "base64")), decipher.final()]).toString("utf8");
  return JSON.parse(plain) as ClockPayload;
}

export type QrTicket = {
  locationId: string;
  deviceId: string;
  nonce: string;
  exp: number;
};

export function signQrTicket(ticket: QrTicket, key = requireClockKey()): string {
  const body = Buffer.from(JSON.stringify(ticket)).toString("base64url");
  const sig = createHmac("sha256", key).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyQrTicket(token: string, key = requireClockKey(), now = Date.now()): QrTicket | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", key).update(body).digest("base64url");
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const ticket = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as QrTicket;
    if (!ticket.locationId || !ticket.deviceId || !ticket.nonce || !ticket.exp) return null;
    if (ticket.exp < now) return null;
    return ticket;
  } catch {
    return null;
  }
}

export function newNonce(): string {
  return randomBytes(16).toString("base64url");
}

export function newDeviceToken(): string {
  return randomBytes(32).toString("base64url");
}

export function pdfFooterHash(content: string, key = requireClockKey()): string {
  return createHmac("sha256", key).update(content).digest("hex");
}
