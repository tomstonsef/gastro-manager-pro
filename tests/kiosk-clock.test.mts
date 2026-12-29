import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  decryptClockPayload,
  encryptClockPayload,
  hmacIndex,
  signQrTicket,
  verifyQrTicket,
} from "../lib/clock-crypto.ts";
import { clockConfirmation, nextClockKind, pinAttemptAllowed } from "../lib/clock-kiosk-rules.ts";

const KEY = Buffer.alloc(32, 7);

test("clock confirmation stays a single Croatian sentence", () => {
  assert.equal(clockConfirmation("IN", "08:02"), "Prijavljen u 08:02");
  assert.equal(clockConfirmation("OUT", "16:05"), "Odjavljen u 16:05");
  assert.equal(nextClockKind(false), "IN");
  assert.equal(nextClockKind(true), "OUT");
  assert.equal(pinAttemptAllowed(5, null, new Date()), false);
});

test("AES-256-GCM roundtrip and HMAC index stay stable", () => {
  const sealed = encryptClockPayload({
    userId: "user-1",
    locationId: "loc-1",
    deviceId: "dev-1",
    kind: "IN",
    occurredAt: "2026-12-29T07:02:00.000Z",
    startedAt: "2026-12-29T07:02:00.000Z",
    endedAt: null,
    note: null,
    source: "KIOSK_PIN",
  }, KEY);
  const opened = decryptClockPayload(sealed, KEY);
  assert.equal(opened.userId, "user-1");
  assert.equal(opened.kind, "IN");
  assert.equal(hmacIndex(KEY, "user-1"), hmacIndex(KEY, "user-1"));
  assert.notEqual(hmacIndex(KEY, "user-1"), hmacIndex(KEY, "user-2"));
});

test("QR ticket is signed, location-bound and expires", () => {
  const token = signQrTicket({ locationId: "loc-1", deviceId: "dev-1", nonce: "abc", exp: Date.now() + 30_000 }, KEY);
  const ticket = verifyQrTicket(token, KEY);
  assert.equal(ticket?.locationId, "loc-1");
  assert.equal(verifyQrTicket(token, KEY, Date.now() + 31_000), null);
  assert.equal(verifyQrTicket(`${token}x`, KEY), null);
});

test("manual SQL and kiosk routes exist", () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261229220000_kiosk_clock/migration.sql", import.meta.url));
  const sql = readFileSync(new URL("../prisma/manual/20261229220000_kiosk_clock.sql", import.meta.url), "utf8");
  const checksum = createHash("sha256").update(migration).digest("hex");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "ClockKioskDevice"/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "ClockEvent"/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "ClockOverviewGrant"/);
  assert.match(sql, /CLOCK_ENCRYPTION_KEY/);
  assert.match(sql, new RegExp(checksum));
  const env = readFileSync(new URL("../.env.example", import.meta.url), "utf8");
  assert.match(env, /CLOCK_ENCRYPTION_KEY/);
});
