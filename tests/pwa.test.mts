import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import manifest from "../app/manifest.ts";

function pngSize(path: URL): { width: number; height: number } {
  const bytes = readFileSync(path);
  assert.equal(bytes.subarray(0, 8).toString("binary"), "\x89PNG\r\n\x1a\n");
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

test("PWA manifest is installable and points at the ZAP icons", () => {
  const data = manifest();
  assert.equal(data.name, "ZAP Manager");
  assert.equal(data.short_name, "ZAP Manager");
  assert.equal(data.start_url, "/");
  assert.equal(data.scope, "/");
  assert.equal(data.display, "standalone");
  assert.equal(data.orientation, "any");
  assert.equal(data.background_color, "#EFE7D8");
  assert.equal(data.theme_color, "#14205A");
  assert.equal(data.lang, "hr");
  assert.deepEqual(
    data.icons?.map((icon) => ({ src: icon.src, sizes: icon.sizes, purpose: icon.purpose })),
    [
      { src: "/icons/icon-192.png", sizes: "192x192", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", purpose: "maskable" },
    ],
  );
});

test("ZAP home-screen icons are real PNGs at the required sizes", () => {
  const icons = [
    ["../public/icons/icon-192.png", 192],
    ["../public/icons/icon-512.png", 512],
    ["../public/icons/icon-maskable-512.png", 512],
    ["../public/icons/apple-touch-icon.png", 180],
  ] as const;

  for (const [relative, size] of icons) {
    const path = new URL(relative, import.meta.url);
    assert.equal(existsSync(path), true, relative);
    assert.deepEqual(pngSize(path), { width: size, height: size });
  }
});
