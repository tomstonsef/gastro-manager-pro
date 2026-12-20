import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { canManageSlinavci as permissionCanManage } from "../lib/permissions.ts";
import {
  buildSlinavacWebhookPayload,
  canDeleteSlinavac,
  canManageSlinavci,
  groupSlinavacItems,
  isAllowedSlinavac,
  MAX_SLINAVAC_BYTES,
  parseSlinavacItems,
  parseSlinavacPatch,
  pickDefaultSlinavacLocation,
  resolvedSlinavacMime,
  slinavacStatusLabel,
  truncateWebhookError,
} from "../lib/slinavci-rules.ts";
import {
  dispatchSlinavacWebhook,
  signSlinavacWebhookBody,
  slinavacWebhookHeaders,
  webhookSecretMatches,
} from "../lib/slinavci-webhook.ts";

const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const pdf = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
const webp = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

test("only OWNER, MANAGER and ADMIN can manage retail receipts", () => {
  for (const role of ["OWNER", "MANAGER", "ADMIN"] as const) {
    assert.equal(canManageSlinavci(role), true);
    assert.equal(permissionCanManage(role), true);
    assert.equal(canDeleteSlinavac(role), true);
  }
  assert.equal(canManageSlinavci("EMPLOYEE"), false);
  assert.equal(canDeleteSlinavac("EMPLOYEE"), false);
});

test("slinavac uploads accept PDF and photos up to 15 MB and reject other files", () => {
  assert.equal(isAllowedSlinavac("image/jpeg", jpeg.length, "racun.jpg", jpeg), true);
  assert.equal(isAllowedSlinavac("image/png", png.length, "racun.png", png), true);
  assert.equal(isAllowedSlinavac("application/pdf", pdf.length, "racun.pdf", pdf), true);
  assert.equal(isAllowedSlinavac("image/webp", webp.length, "racun.webp", webp), true);
  assert.equal(resolvedSlinavacMime("application/octet-stream", "scan.jpg", jpeg), "image/jpeg");
  assert.equal(isAllowedSlinavac("image/heic", 1200, "racun.heic", Uint8Array.from([0x00, 0x01, 0x02])), false);
  assert.equal(isAllowedSlinavac("image/jpeg", 0, "prazno.jpg", jpeg), false);
  assert.equal(isAllowedSlinavac("image/jpeg", MAX_SLINAVAC_BYTES + 1, "veliko.jpg", jpeg), false);
});

test("status labels stay Croatian and include Remaris number or review note", () => {
  assert.equal(slinavacStatusLabel("PENDING_REMARIS"), "Čeka unos u Remaris");
  assert.equal(slinavacStatusLabel("DRAFT_IN_REMARIS", "1842"), "Nacrt u Remarisu · Br. 1842");
  assert.equal(slinavacStatusLabel("POSTED"), "Provedeno");
  assert.equal(slinavacStatusLabel("NEEDS_REVIEW", null, "Nije R-1"), "Za provjeru · Nije R-1");
});

test("default location prefers ZAP Kitchen & Bar aliases", () => {
  const locations = [
    { id: "gripe", name: "ZAP Gripe" },
    { id: "kitchen", name: "Zap Kitchen and Bar" },
  ];
  assert.equal(pickDefaultSlinavacLocation(locations)?.id, "kitchen");
  assert.equal(pickDefaultSlinavacLocation([{ id: "gripe", name: "ZAP Gripe" }])?.id, "gripe");
  assert.equal(pickDefaultSlinavacLocation([]), null);
});

test("parsed receipt items keep Remaris groups and reject nameless rows", () => {
  const items = parseSlinavacItems([
    { rawName: "Coca Cola 0.25", remarisArticle: "Coca Cola", remarisGroup: "Sokovi", quantity: 24, unit: "kom", netUnitPrice: 0.8, netTotal: 19.2, vatRate: 25, vatAmount: 4.8, grossTotal: 24 },
    { rawName: "Kava 1kg", remarisGroup: "Kave", quantity: "2", unit: "kg" },
  ]);
  assert.equal(items?.length, 2);
  assert.deepEqual(
    groupSlinavacItems(items ?? []).map((group) => group.group),
    ["Sokovi", "Kave"],
  );
  assert.throws(() => parseSlinavacItems([{ remarisGroup: "Sokovi" }]), /nema naziv/);
  assert.throws(() => parseSlinavacItems({ rawName: "x" }), /nisu ispravne/);
});

test("PATCH validation accepts Remaris tracking fields and rejects unknown status", () => {
  const patch = parseSlinavacPatch({
    status: "DRAFT_IN_REMARIS",
    remarisDocNumber: " 1842 ",
    supplierName: "Tommy",
    receiptDate: "2026-12-18",
    invoiceNumber: "R1-99",
    paymentMethod: "kartica",
    isR1Verified: true,
    netAmount: "19,20",
    vatAmount: 4.8,
    grossAmount: 24,
    itemsJson: [{ rawName: "Sok", remarisGroup: "Sokovi", quantity: 1 }],
  });
  assert.equal(patch.status, "DRAFT_IN_REMARIS");
  assert.equal(patch.remarisDocNumber, "1842");
  assert.equal(patch.netAmount, 19.2);
  assert.equal(patch.itemsJson?.[0]?.rawName, "Sok");
  assert.throws(() => parseSlinavacPatch({ status: "BOOKED" }), /Status nije ispravan/);
  assert.throws(() => parseSlinavacPatch({ status: "NEEDS_REVIEW", reviewNote: "" }), /bilješku/);
  assert.throws(() => parseSlinavacPatch({}), /Nema izmjena/);
});

test("webhook payload, HMAC signature and headers match the assistant contract", () => {
  const payload = buildSlinavacWebhookPayload({
    receiptId: "rcpt-1",
    companyId: "co-1",
    locationName: "ZAP Kitchen & Bar",
    fileName: "tommy.jpg",
    mimeType: "image/jpeg",
    sizeBytes: 2048,
    createdAt: "2026-12-19T12:00:00.000Z",
  });
  assert.deepEqual(payload, {
    event: "slinavac.uploaded",
    receiptId: "rcpt-1",
    companyId: "co-1",
    locationName: "ZAP Kitchen & Bar",
    fileName: "tommy.jpg",
    mimeType: "image/jpeg",
    sizeBytes: 2048,
    downloadPath: "/api/slinavci/rcpt-1/file",
    statusPath: "/api/slinavci/rcpt-1",
    createdAt: "2026-12-19T12:00:00.000Z",
  });
  const rawBody = JSON.stringify(payload);
  const secret = "webhook-secret-value";
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  assert.equal(signSlinavacWebhookBody(rawBody, secret), expected);
  const headers = slinavacWebhookHeaders(rawBody, secret);
  assert.equal(headers.Authorization, `Bearer ${secret}`);
  assert.equal(headers["X-Hub-Signature-256"], `sha256=${expected}`);
  assert.equal(headers["Content-Type"], "application/json");
  assert.equal(slinavacWebhookHeaders(rawBody).Authorization, undefined);
  assert.equal(webhookSecretMatches(secret, secret), true);
  assert.equal(webhookSecretMatches("other", secret), false);
});

test("webhook dispatch is best-effort, records HTTP failures and never leaks the secret", async () => {
  const payload = buildSlinavacWebhookPayload({
    receiptId: "rcpt-2",
    companyId: "co-1",
    locationName: null,
    fileName: "studenac.pdf",
    mimeType: "application/pdf",
    sizeBytes: 100,
    createdAt: new Date("2026-12-19T12:00:00.000Z"),
  });
  const skipped = await dispatchSlinavacWebhook(payload, { env: {} });
  assert.deepEqual(skipped, { ok: true, skipped: true });

  const calls: Array<{ url: string; headers: HeadersInit | undefined; body: BodyInit | null | undefined }> = [];
  const ok = await dispatchSlinavacWebhook(payload, {
    env: { SLINAVAC_WEBHOOK_URL: "https://assistant.example/hooks/slinavac", SLINAVAC_WEBHOOK_SECRET: "super-secret" },
    fetchImpl: async (url, init) => {
      calls.push({ url, headers: init.headers, body: init.body });
      return new Response("ok", { status: 202 });
    },
  });
  assert.deepEqual(ok, { ok: true, skipped: false, status: 202 });
  assert.equal(calls[0]?.url, "https://assistant.example/hooks/slinavac");
  assert.equal((calls[0]?.headers as Record<string, string>).Authorization, "Bearer super-secret");
  assert.match(String((calls[0]?.headers as Record<string, string>)["X-Hub-Signature-256"]), /^sha256=[0-9a-f]{64}$/);

  const failed = await dispatchSlinavacWebhook(payload, {
    env: { SLINAVAC_WEBHOOK_URL: "https://assistant.example/hooks/slinavac", SLINAVAC_WEBHOOK_SECRET: "super-secret" },
    fetchImpl: async () => new Response("nope", { status: 500 }),
  });
  assert.equal(failed.ok, false);
  if (!failed.ok) {
    assert.match(failed.error, /HTTP 500/);
    assert.doesNotMatch(failed.error, /super-secret/);
  }

  const leaked = truncateWebhookError("Bearer super-secret failed at https://assistant.example/hooks/slinavac", ["super-secret"]);
  assert.doesNotMatch(leaked, /super-secret/);
  assert.match(leaked, /skriveno/);
});

test("user-facing copy names the module Računi (izvan e-Računa) and keeps internal slinavci routes", () => {
  const page = readFileSync(new URL("../app/primke/page.tsx", import.meta.url), "utf8");
  const upload = readFileSync(new URL("../app/primke/SlinavciUpload.tsx", import.meta.url), "utf8");
  const actions = readFileSync(new URL("../app/primke/SlinavciCardActions.tsx", import.meta.url), "utf8");
  const shell = readFileSync(new URL("../components/AppShell.tsx", import.meta.url), "utf8");
  const home = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  const apiList = readFileSync(new URL("../app/api/slinavci/route.ts", import.meta.url), "utf8");
  const apiItem = readFileSync(new URL("../app/api/slinavci/[id]/route.ts", import.meta.url), "utf8");
  const apiFile = readFileSync(new URL("../app/api/slinavci/[id]/file/route.ts", import.meta.url), "utf8");
  const lib = readFileSync(new URL("../lib/slinavci.ts", import.meta.url), "utf8");

  assert.match(page, /Računi \(izvan e-Računa\)/);
  assert.match(page, /Svi računi koji nisu e-Računi \(papirnati, gotovinski, R1 i ostali računi\)/);
  assert.match(page, /Nema računa za ovaj prikaz/);
  assert.match(page, /href="\/primke\?tab=slinavci"/);
  assert.match(upload, /Učitaj račun/);
  assert.match(upload, /Slikaj ili učitaj račun/);
  assert.match(actions, /Obrisati ovaj račun i originalni sken/);
  assert.match(shell, /Računi \(izvan e-Računa\)/);
  assert.match(shell, />Računi</);
  assert.match(home, /Računi \(izvan e-Računa\)/);
  assert.match(apiList, /Nemate ovlast za račune \(izvan e-Računa\)/);
  assert.match(apiItem, /Račun nije pronađen/);
  assert.match(apiFile, /Preuzet račun \(izvan e-Računa\)/);
  assert.match(lib, /Račun je zaprimljen/);
  assert.match(lib, /canManageSlinavci/);

  const oldCopy = [
    ">Slinavci<",
    "Učitaj slinavac",
    "Slikaj ili učitaj slinavac",
    "Nema slinavaca",
    "Nemate ovlast za slinavce",
    "Slinavac nije",
    "Slinavci nisu",
    "Obrisati ovaj slinavac",
    "Modul slinavaca",
    "Primke i slinavci",
    "Preuzet slinavac",
    "Slinavac je",
    "Odaberite barem jedan slinavac",
    "Učitavanje slinavca",
    "brisanje slinavca",
  ];
  for (const source of [page, upload, actions, shell, home, apiList, apiItem, apiFile, lib]) {
    for (const phrase of oldCopy) {
      assert.equal(source.includes(phrase), false, phrase);
    }
  }
});

test("manual RetailReceipt SQL matches the migration checksum and stays additive", () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261219180000_retail_receipts/migration.sql", import.meta.url));
  const manual = readFileSync(new URL("../prisma/manual/20261219180000_retail_receipts.sql", import.meta.url), "utf8");
  const checksum = createHash("sha256").update(migration).digest("hex");
  assert.equal(checksum, "2d1becc6bc790e425f6d218e43474fbdb8cc30e20d5c94b07e069207f2aeb06d");
  assert.match(manual, new RegExp(checksum));
  assert.match(manual, /CREATE TABLE IF NOT EXISTS "RetailReceipt"/);
  assert.match(manual, /CREATE INDEX IF NOT EXISTS "RetailReceipt_companyId_status_idx"/);
  assert.match(manual, /ALTER TABLE "RetailReceipt" ENABLE ROW LEVEL SECURITY;/);
  assert.doesNotMatch(manual, /CREATE POLICY/i);
  assert.doesNotMatch(manual, /FORCE ROW LEVEL SECURITY/i);
});
