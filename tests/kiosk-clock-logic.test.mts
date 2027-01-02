import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseZagrebInput, zagrebDayRange, zagrebLocalToDate, zagrebOffsetMs } from "../lib/clock-time.ts";
import { CLOCK_PIN_COMPANY_MAX, pinAfterKey } from "../lib/clock-kiosk-rules.ts";

test("Zagreb offset is +1h in winter and +2h in summer", () => {
  assert.equal(zagrebOffsetMs(new Date("2027-01-15T12:00:00Z")), 60 * 60 * 1000);
  assert.equal(zagrebOffsetMs(new Date("2027-07-15T12:00:00Z")), 2 * 60 * 60 * 1000);
});

test("Zagreb wall-clock times convert to the right instant across DST", () => {
  assert.equal(zagrebLocalToDate("2027-01-01", "00:00")?.toISOString(), "2026-12-31T23:00:00.000Z");
  assert.equal(zagrebLocalToDate("2027-07-01", "08:30")?.toISOString(), "2027-07-01T06:30:00.000Z");
  assert.equal(zagrebLocalToDate("2027-13-01", "00:00"), null);
  assert.equal(zagrebLocalToDate("2027-01-01", "25:00"), null);
});

test("day range covers Zagreb midnight, not UTC midnight", () => {
  const range = zagrebDayRange("2027-01-02");
  assert.ok(range);
  // 00:30 on 2 Jan in Zagreb is 23:30 UTC on 1 Jan: it must belong to 2 Jan.
  const earlyMorning = new Date("2027-01-01T23:30:00Z");
  assert.ok(earlyMorning >= range.start && earlyMorning < range.end);
  // 23:30 on 1 Jan in Zagreb is 22:30 UTC on 1 Jan: it must not.
  assert.equal(new Date("2027-01-01T22:30:00Z") >= range.start, false);
});

test("summer and winter days have correct lengths", () => {
  const winter = zagrebDayRange("2027-01-10")!;
  const summerSwitch = zagrebDayRange("2027-03-28")!;
  const summer = zagrebDayRange("2027-07-10")!;
  assert.equal((winter.end.getTime() - winter.start.getTime()) / 3_600_000, 24);
  assert.equal((summerSwitch.end.getTime() - summerSwitch.start.getTime()) / 3_600_000, 23);
  assert.equal((summer.end.getTime() - summer.start.getTime()) / 3_600_000, 24);
});

test("correction input is read as Zagreb local time unless it carries an offset", () => {
  assert.equal(parseZagrebInput("2027-01-05T08:02")?.toISOString(), "2027-01-05T07:02:00.000Z");
  assert.equal(parseZagrebInput("2027-01-05T08:02:30")?.toISOString(), "2027-01-05T07:02:30.000Z");
  assert.equal(parseZagrebInput("2027-01-05T07:02:00Z")?.toISOString(), "2027-01-05T07:02:00.000Z");
  assert.equal(parseZagrebInput(""), null);
  assert.equal(parseZagrebInput("nije datum"), null);
});

test("PIN keypad: digits append, backspace deletes one, C clears, length capped at 6", () => {
  assert.equal(pinAfterKey("", "1"), "1");
  assert.equal(pinAfterKey("12", "⌫"), "1");
  assert.equal(pinAfterKey("", "⌫"), "");
  assert.equal(pinAfterKey("1234", "C"), "");
  assert.equal(pinAfterKey("123456", "7"), "123456");
  assert.equal(pinAfterKey("12", "OK"), "12");
  assert.equal(pinAfterKey("12", "x"), "12");
});

test("company-wide PIN limit is set", () => {
  assert.ok(CLOCK_PIN_COMPANY_MAX >= 20);
});

test("punch path claims QR nonces atomically and before the PIN check", () => {
  const source = readFileSync(new URL("../lib/clock-kiosk.ts", import.meta.url), "utf8");
  assert.match(source, /clockQrNonce\.updateMany\(\{\s*where: \{ id: row\.id, usedAt: null/);
  const punch = source.slice(source.indexOf("export async function punchClock("), source.indexOf("export async function punchFromKiosk("));
  assert.ok(punch.indexOf("consumeNonce(") < punch.indexOf("findUserByPin("), "QR must be spent before PIN lookup");
  assert.match(punch, /pg_advisory_xact_lock\(hashtext\(\$\{user\.id\}\)\)/);
});

test("clock overview and PDF never use UTC midnight as the Zagreb day", () => {
  const source = readFileSync(new URL("../lib/clock-kiosk.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /T00:00:00\.000Z/);
});
