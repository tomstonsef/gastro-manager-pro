import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { AuthSecretError, resolveAuthSecret } from "../lib/auth-secret.ts";
import { databaseErrorFields, redactConnectionStrings } from "../lib/db-log.ts";
import { employeeSchema } from "../lib/employee-input.ts";
import { centsToEuros, eurosToCents } from "../lib/money.ts";
import { logoSrc, normalizeAccent, normalizeLogoKey } from "../lib/brand.ts";
import { categoryMatchesKind, summarizeMonth } from "../lib/finance-rules.ts";
import { applyDelta, isLowStock, isOib, movementDelta, normalizeCategory, parseQuantity, REMARIS_GROUPS, stocktakeDelta } from "../lib/inventory-rules.ts";
import { canManageFinance, canManageInventory } from "../lib/permissions.ts";
import { daysUntilExpiry, expiryState, formatMinutes, isAllowedDocument, minutesBetween, mondayOf, sanitaryLabel } from "../lib/ops-rules.ts";
import { canAssignRole, canEditMember, canManageEmployees, canSeeSalary } from "../lib/permissions.ts";
import { clientIp, hashIp } from "../lib/ip.ts";
import { decideLockout, PIN_LOCKOUT_MS, PIN_MAX_ATTEMPTS, shouldLockAfterFailure } from "../lib/lockout.ts";
import { isSameOrigin } from "../lib/origin.ts";
import { highestRole, initials } from "../lib/roles.ts";
import { setupTokenMatches, setupTokenStatus } from "../lib/setup-token.ts";
import { slugify } from "../lib/slug.ts";
import { pinSchema, setupSchema } from "../lib/validation.ts";

test("importing the secret helper does not throw when production has no AUTH_SECRET", () => {
  const result = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "--input-type=module", "-e", "import './lib/auth-secret.ts'; console.log('imported')"],
    {
      cwd: new URL("..", import.meta.url),
      env: { ...process.env, NODE_ENV: "production", AUTH_SECRET: "" },
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /imported/);
});

test("production rejects a short or public AUTH_SECRET only when the function runs", () => {
  assert.throws(() => resolveAuthSecret({ NODE_ENV: "production", AUTH_SECRET: "short" } as NodeJS.ProcessEnv), AuthSecretError);
  assert.throws(
    () =>
      resolveAuthSecret({
        NODE_ENV: "production",
        AUTH_SECRET: "replace-with-a-long-random-secret-at-least-32-characters",
      } as NodeJS.ProcessEnv),
    /public example/,
  );
  const secret = "a".repeat(32);
  assert.equal(resolveAuthSecret({ NODE_ENV: "production", AUTH_SECRET: `  ${secret}  ` } as NodeJS.ProcessEnv), secret);
});

test("development ignores a missing secret instead of signing with it", () => {
  const secret = resolveAuthSecret({ NODE_ENV: "development" } as NodeJS.ProcessEnv);
  assert.ok(secret.length >= 32);
});

test("lockout allows four failures and blocks the fifth until the window ends", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  assert.deepEqual(decideLockout({ failedAttempts: 4, lockedUntil: null, now }), {
    action: "allow",
    resetCounter: false,
  });
  const blocked = decideLockout({ failedAttempts: PIN_MAX_ATTEMPTS, lockedUntil: null, now });
  assert.equal(blocked.action, "reject");
  if (blocked.action === "reject") {
    assert.equal(blocked.retryAt.getTime() - now.getTime(), PIN_LOCKOUT_MS);
  }
  const future = new Date(now.getTime() + 60_000);
  assert.equal(decideLockout({ failedAttempts: 5, lockedUntil: future, now }).action, "reject");
  const past = new Date(now.getTime() - 60_000);
  assert.deepEqual(decideLockout({ failedAttempts: 5, lockedUntil: past, now }), {
    action: "allow",
    resetCounter: true,
  });
  assert.equal(shouldLockAfterFailure(4), false);
  assert.equal(shouldLockAfterFailure(5), true);
});

test("origin check blocks cross-site posts and allows same-host requests", () => {
  assert.equal(isSameOrigin(new Request("https://app.example/api/auth/pin", { method: "POST" })), true);
  assert.equal(
    isSameOrigin(
      new Request("https://app.example/api/auth/pin", {
        method: "POST",
        headers: { origin: "https://app.example", host: "app.example" },
      }),
    ),
    true,
  );
  assert.equal(
    isSameOrigin(
      new Request("https://app.example/api/auth/pin", {
        method: "POST",
        headers: { origin: "https://evil.example", host: "app.example" },
      }),
    ),
    false,
  );
});

test("client IP uses the first forwarded address and the hash hides it", () => {
  const request = new Request("https://app.example", {
    headers: { "x-forwarded-for": "203.0.113.8, 10.0.0.1" },
  });
  assert.equal(clientIp(request), "203.0.113.8");
  const hash = hashIp(clientIp(request), "secret-secret-secret-secret-secret");
  assert.equal(hash.length, 64);
  assert.equal(hash.includes("203.0.113.8"), false);
});

test("slugs keep Croatian names readable", () => {
  assert.equal(slugify("Đakovo kuhinja"), "dakovo-kuhinja");
  assert.equal(slugify("  Čevapčići  "), "cevapcici");
  assert.equal(slugify("!!!"), "tvrtka");
});

test("role rank and initials", () => {
  assert.equal(highestRole(["EMPLOYEE", "MANAGER", "ADMIN"]), "ADMIN");
  assert.equal(highestRole([]), "EMPLOYEE");
  assert.equal(initials("Ana Horvat"), "AH");
  assert.equal(initials("čedo"), "Č");
});

test("setup token is optional until it is configured", () => {
  assert.equal(setupTokenStatus({} as NodeJS.ProcessEnv), "off");
  assert.equal(setupTokenMatches(undefined, {} as NodeJS.ProcessEnv), true);
  assert.equal(setupTokenStatus({ SETUP_TOKEN: "short" } as NodeJS.ProcessEnv), "invalid");
  assert.equal(setupTokenMatches("short", { SETUP_TOKEN: "short" } as NodeJS.ProcessEnv), false);
  const env = { SETUP_TOKEN: "correct-token-value" } as NodeJS.ProcessEnv;
  assert.equal(setupTokenStatus(env), "on");
  assert.equal(setupTokenMatches("correct-token-value", env), true);
  assert.equal(setupTokenMatches("wrong-token-value!!", env), false);
});

test("PIN and setup payloads accept 4 to 6 digits and reject the rest", () => {
  assert.equal(pinSchema.safeParse({ identifier: "Ana Horvat", companyId: "ck123abc", pin: "1234" }).success, true);
  assert.equal(pinSchema.safeParse({ identifier: "ana@tvrtka.hr", companyId: "ck123abc", pin: "123456" }).success, true);
  assert.equal(pinSchema.safeParse({ identifier: "Ana Horvat", companyId: "ck123abc", pin: "1234567" }).success, false);
  assert.equal(pinSchema.safeParse({ identifier: "Ana Horvat", companyId: "ck123abc", pin: "12ab" }).success, false);
  assert.equal(pinSchema.safeParse({ userId: "ck123abc", pin: "1234" }).success, false);
  assert.equal(
    setupSchema.safeParse({
      companyName: "Kuhinja",
      locationName: "Centar",
      ownerName: "Ana Horvat",
      email: "",
      pin: "123456",
    }).success,
    true,
  );
  assert.equal(
    setupSchema.safeParse({
      companyName: "Kuhinja",
      locationName: "Centar",
      ownerName: "Ana Horvat",
      email: "nije-email",
      pin: "123456",
    }).success,
    false,
  );
});

test("database diagnostics redact connection strings and keep the Prisma code", () => {
  const pooled = "postgresql://postgres.project:s3cret@aws-1-eu-west-1.pooler.supabase.com:5432/postgres?sslmode=require";
  const direct = "postgres://user:pw@db.internal:5432/postgres";
  const error = Object.assign(new Error(`Can't reach database at ${pooled} or ${direct}`), {
    errorCode: "P1001",
    clientVersion: "6.19.3",
  });
  const fields = databaseErrorFields(error);
  assert.equal(fields.name, "Error");
  assert.equal(fields.code, "P1001");
  assert.equal(fields.clientVersion, "6.19.3");
  assert.equal(fields.message.includes("s3cret"), false);
  assert.equal(fields.message.includes("pw@"), false);
  assert.match(fields.message, /postgresql:\/\/\*\*\*/);
  assert.equal(databaseErrorFields(Object.assign(new Error("auth failed"), { code: "P1000" })).code, "P1000");
  assert.equal(redactConnectionStrings("no url here"), "no url here");
});

test("employee permissions follow owner, admin and manager scope", () => {
  assert.equal(canManageEmployees("OWNER"), true);
  assert.equal(canManageEmployees("ADMIN"), true);
  assert.equal(canManageEmployees("MANAGER"), true);
  assert.equal(canManageEmployees("EMPLOYEE"), false);
  assert.equal(canSeeSalary("ADMIN"), true);
  assert.equal(canSeeSalary("MANAGER"), false);
  assert.equal(canAssignRole("ADMIN", "OWNER"), false);
  assert.equal(canAssignRole("ADMIN", "MANAGER"), true);
  assert.equal(canAssignRole("MANAGER", "EMPLOYEE"), true);
  assert.equal(canAssignRole("MANAGER", "ADMIN"), false);
  assert.equal(canEditMember("MANAGER", "EMPLOYEE"), true);
  assert.equal(canEditMember("MANAGER", "OWNER"), false);
  assert.equal(canEditMember("OWNER", "OWNER"), true);
});

test("salary is stored in cents and employee input rejects a short PIN", () => {
  assert.equal(eurosToCents("1200,50"), 120050);
  assert.equal(eurosToCents(""), null);
  assert.equal(centsToEuros(120050), "1200,50");
  assert.throws(() => eurosToCents("12.345"));
  assert.equal(
    employeeSchema.safeParse({
      fullName: "Ana Horvat",
      email: "",
      phone: "",
      jobTitle: "Konobar",
      locationId: "loc1",
      role: "EMPLOYEE",
      contractType: "INDEFINITE",
      startedOn: "2026-01-01",
      endedOn: "",
      salary: "",
      pin: "1234",
      status: "ACTIVE",
    }).success,
    true,
  );
  assert.equal(
    employeeSchema.safeParse({
      fullName: "Ana Horvat",
      email: "",
      phone: "",
      jobTitle: "",
      locationId: "loc1",
      role: "EMPLOYEE",
      contractType: "",
      startedOn: "",
      endedOn: "",
      salary: "",
      pin: "12",
      status: "ACTIVE",
    }).success,
    false,
  );
});

test("phase 3 rules cover documents, hours and week start", () => {
  assert.equal(isAllowedDocument("application/pdf", 1000), true);
  assert.equal(isAllowedDocument("text/plain", 1000), false);
  assert.equal(isAllowedDocument("image/png", 5 * 1024 * 1024), false);
  assert.equal(minutesBetween(new Date("2026-12-16T08:00:00Z"), new Date("2026-12-16T10:30:00Z")), 150);
  assert.equal(formatMinutes(150), "2 h 30 min");
  assert.equal(mondayOf("2026-12-16"), "2026-12-14");
  assert.equal(expiryState(new Date("2026-12-01T00:00:00Z"), new Date("2026-12-16T00:00:00Z")), "expired");
  assert.equal(expiryState(new Date("2026-12-20T00:00:00Z"), new Date("2026-12-16T00:00:00Z")), "soon");
  assert.equal(expiryState(null, new Date("2026-12-16T00:00:00Z")), "none");
});

test("location branding accepts bundled marks and hex colours only", () => {
  assert.equal(normalizeLogoKey("kitchen-bar"), "kitchen-bar");
  assert.equal(normalizeLogoKey("street-food"), "street-food");
  assert.equal(normalizeLogoKey("druga-lokacija"), null);
  assert.equal(normalizeAccent("#db232f"), "#DB232F");
  assert.equal(normalizeAccent("red"), null);
  assert.equal(logoSrc("pancakes"), "/brand/zap-pancakes.webp");
  assert.equal(logoSrc("nista"), null);
});

test("inventory math keeps stock non-negative and flags the minimum", () => {
  assert.equal(canManageInventory("MANAGER"), true);
  assert.equal(canManageInventory("EMPLOYEE"), false);
  assert.equal(parseQuantity("1,250"), 1.25);
  assert.equal(parseQuantity("-1"), null);
  assert.equal(movementDelta("IN", 2), 2);
  assert.equal(movementDelta("WASTE", 0.5), -0.5);
  assert.equal(movementDelta("ADJUSTMENT", -1.5), -1.5);
  assert.equal(applyDelta(3, -1), 2);
  assert.equal(applyDelta(1, -2), null);
  assert.equal(isLowStock(2, 2), true);
  assert.equal(isLowStock(2.1, 2), false);
  assert.equal(stocktakeDelta(10, 8), -2);
  assert.equal(isOib(""), true);
  assert.equal(isOib("12345678901"), true);
  assert.equal(isOib("123"), false);
  assert.equal(REMARIS_GROUPS.length, 19);
  assert.equal(REMARIS_GROUPS.includes("Napitci"), true);
  assert.equal(REMARIS_GROUPS.includes("matcha kg"), true);
  assert.equal(normalizeCategory("povrće konz."), "povrće konz.");
  assert.equal(normalizeCategory("Ulja"), "Ulja");
  assert.equal(normalizeCategory("a"), null);
});

test("finance totals, overdue bills and the 30-day sanitary window", () => {
  assert.equal(canManageFinance("EMPLOYEE"), false);
  assert.equal(canManageFinance("MANAGER"), true);
  assert.equal(canManageFinance("OWNER"), true);
  assert.equal(categoryMatchesKind("EXPENSE", "NAJAM"), true);
  assert.equal(categoryMatchesKind("INCOME", "NAJAM"), false);
  assert.equal(categoryMatchesKind("INCOME", "PRIHOD_WOLT"), true);
  const summary = summarizeMonth([
    { kind: "INCOME", category: "PRIHOD_KASA", amountCents: 10000, paymentStatus: "PAID", dueDate: null },
    { kind: "EXPENSE", category: "NAJAM", amountCents: 4000, paymentStatus: "UNPAID", dueDate: "2026-12-01" },
    { kind: "EXPENSE", category: "REZIJE", amountCents: 1500, paymentStatus: "UNPAID", dueDate: "2026-12-31" },
  ], "2026-12-16");
  assert.equal(summary.income, 10000);
  assert.equal(summary.expense, 5500);
  assert.equal(summary.net, 4500);
  assert.equal(summary.unpaidCount, 2);
  assert.equal(summary.unpaidTotal, 5500);
  assert.equal(summary.overdueCount, 1);
  assert.equal(summary.overdueTotal, 4000);
  assert.equal(summary.byCategory.NAJAM, -4000);
  const now = new Date("2026-12-16T12:00:00Z");
  assert.equal(daysUntilExpiry(new Date("2027-01-15T00:00:00Z"), now), 30);
  assert.equal(expiryState(new Date("2027-01-15T00:00:00Z"), now), "soon");
  assert.equal(expiryState(new Date("2027-01-16T00:00:00Z"), now), "none");
  assert.match(sanitaryLabel(new Date("2026-12-20T00:00:00Z"), now).text, /Istječe za 4 dana/);
  assert.equal(sanitaryLabel(new Date("2026-12-01T00:00:00Z"), now).tone, "expired");
  assert.equal(sanitaryLabel(null, now).text, "Nije unesena");
});
