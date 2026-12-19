import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const DOCUMENT_BUCKET = "documents";
export const DEFAULT_LOCAL_STORAGE_DIR = "/data/documents";

export type StorageDriver = "local" | "supabase";

export class StoragePathError extends Error {
  constructor(message = "Putanja datoteke nije ispravna.") {
    super(message);
    this.name = "StoragePathError";
  }
}

type EnvLike = Record<string, string | undefined>;

function envValue(env: EnvLike, name: string): string {
  return env[name]?.trim() ?? "";
}

export function supabaseStorageConfigured(env: EnvLike = process.env): boolean {
  return Boolean(envValue(env, "SUPABASE_URL") && envValue(env, "SUPABASE_SERVICE_ROLE_KEY"));
}

export function localStorageRoot(env: EnvLike = process.env): string {
  return envValue(env, "LOCAL_STORAGE_DIR") || DEFAULT_LOCAL_STORAGE_DIR;
}

export function resolveStorageDriver(env: EnvLike = process.env): StorageDriver | null {
  const explicit = envValue(env, "STORAGE_DRIVER").toLowerCase();
  if (explicit === "local") return "local";
  if (explicit === "supabase") return supabaseStorageConfigured(env) ? "supabase" : null;
  if (envValue(env, "LOCAL_STORAGE_DIR") && !supabaseStorageConfigured(env)) return "local";
  if (supabaseStorageConfigured(env)) return "supabase";
  return null;
}

export function storageConfigured(env: EnvLike = process.env): boolean {
  return resolveStorageDriver(env) !== null;
}

export function resolveLocalStoragePath(storagePath: string, rootDir = localStorageRoot()): string {
  if (!storagePath || storagePath.includes("\0")) {
    throw new StoragePathError();
  }
  if (path.isAbsolute(storagePath) || storagePath.startsWith("/") || storagePath.startsWith("\\")) {
    throw new StoragePathError();
  }
  const segments = storagePath.split(/[\\/]+/);
  if (segments.some((segment) => segment === ".." || segment === "")) {
    throw new StoragePathError();
  }

  const root = path.resolve(rootDir);
  const resolved = path.resolve(root, storagePath);
  const relative = path.relative(root, resolved);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new StoragePathError();
  }
  const rootPrefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (resolved !== root && !resolved.startsWith(rootPrefix)) {
    throw new StoragePathError();
  }
  return resolved;
}

export async function uploadLocalDocumentBytes(
  storagePath: string,
  bytes: Buffer,
  rootDir = localStorageRoot(),
): Promise<void> {
  const target = resolveLocalStoragePath(storagePath, rootDir);
  await mkdir(path.dirname(target), { recursive: true, mode: 0o750 });
  await writeFile(target, bytes, { flag: "wx", mode: 0o640 });
}

export async function downloadLocalDocumentBytes(
  storagePath: string,
  rootDir = localStorageRoot(),
): Promise<Buffer> {
  const target = resolveLocalStoragePath(storagePath, rootDir);
  return readFile(target);
}

export async function deleteLocalDocumentBytes(
  storagePath: string,
  rootDir = localStorageRoot(),
): Promise<void> {
  const target = resolveLocalStoragePath(storagePath, rootDir);
  try {
    await unlink(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
