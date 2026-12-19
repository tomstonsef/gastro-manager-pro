import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  deleteLocalDocumentBytes,
  downloadLocalDocumentBytes,
  resolveLocalStoragePath,
  resolveStorageDriver,
  storageConfigured,
  StoragePathError,
  uploadLocalDocumentBytes,
} from "../lib/storage-driver.ts";

test("driver selection prefers an explicit local or supabase setting", () => {
  assert.equal(resolveStorageDriver({ STORAGE_DRIVER: "local" }), "local");
  assert.equal(
    resolveStorageDriver({
      STORAGE_DRIVER: "local",
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service-role",
    }),
    "local",
  );
  assert.equal(
    resolveStorageDriver({
      STORAGE_DRIVER: "supabase",
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service-role",
    }),
    "supabase",
  );
  assert.equal(resolveStorageDriver({ STORAGE_DRIVER: "supabase" }), null);
  assert.equal(storageConfigured({ STORAGE_DRIVER: "supabase" }), false);
});

test("driver selection keeps Vercel + Supabase as the default and enables local fallback", () => {
  assert.equal(
    resolveStorageDriver({
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service-role",
    }),
    "supabase",
  );
  assert.equal(resolveStorageDriver({ LOCAL_STORAGE_DIR: "/data/documents" }), "local");
  assert.equal(
    resolveStorageDriver({
      LOCAL_STORAGE_DIR: "/data/documents",
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service-role",
    }),
    "supabase",
  );
  assert.equal(resolveStorageDriver({}), null);
  assert.equal(storageConfigured({}), false);
  assert.equal(storageConfigured({ STORAGE_DRIVER: "local" }), true);
});

test("local storage uploads, downloads and deletes a document", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "zap-storage-"));
  try {
    const storagePath = "company-1/doc-1/ugovor.pdf";
    const bytes = Buffer.from("pdf-bytes");
    await uploadLocalDocumentBytes(storagePath, bytes, root);
    const downloaded = await downloadLocalDocumentBytes(storagePath, root);
    assert.equal(downloaded.equals(bytes), true);
    assert.equal((await readFile(path.join(root, storagePath))).equals(bytes), true);
    await deleteLocalDocumentBytes(storagePath, root);
    await assert.rejects(() => downloadLocalDocumentBytes(storagePath, root));
    await deleteLocalDocumentBytes(storagePath, root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("local storage rejects path traversal and absolute paths", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "zap-storage-"));
  try {
    const attacks = [
      "../etc/passwd",
      "company/../../etc/passwd",
      "/etc/passwd",
      "company/doc/../../../etc/passwd",
      "company/./../../secret",
      "..",
      "company/\0/file.pdf",
    ];
    for (const attack of attacks) {
      assert.throws(() => resolveLocalStoragePath(attack, root), StoragePathError);
      await assert.rejects(() => uploadLocalDocumentBytes(attack, Buffer.from("x"), root), StoragePathError);
    }
    const safe = resolveLocalStoragePath("company-1/doc-1/racun.pdf", root);
    assert.equal(safe.startsWith(path.resolve(root) + path.sep), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
