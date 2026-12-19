import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  DOCUMENT_BUCKET,
  deleteLocalDocumentBytes,
  downloadLocalDocumentBytes,
  resolveStorageDriver,
  storageConfigured as driverConfigured,
  uploadLocalDocumentBytes,
} from "@/lib/storage-driver";

export { DOCUMENT_BUCKET, localStorageRoot, resolveStorageDriver, type StorageDriver } from "@/lib/storage-driver";

export function storageConfigured(): boolean {
  return driverConfigured();
}

export function storageClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const STORAGE_MISSING_MESSAGE =
  "Arhiva datoteka još nije povezana. Na Vercelu postavite SUPABASE_URL i SUPABASE_SERVICE_ROLE_KEY te privatni bucket documents. Na vlastitom Ubuntu poslužitelju postavite STORAGE_DRIVER=local i LOCAL_STORAGE_DIR.";

export class StorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageError";
  }
}

function requireDriver() {
  const driver = resolveStorageDriver();
  if (!driver) throw new StorageError(STORAGE_MISSING_MESSAGE);
  return driver;
}

export async function uploadDocumentBytes(storagePath: string, bytes: Buffer, contentType: string): Promise<void> {
  const driver = requireDriver();
  if (driver === "local") {
    await uploadLocalDocumentBytes(storagePath, bytes);
    return;
  }
  const client = storageClient();
  if (!client) throw new StorageError(STORAGE_MISSING_MESSAGE);
  const uploaded = await client.storage.from(DOCUMENT_BUCKET).upload(storagePath, bytes, { contentType, upsert: false });
  if (uploaded.error) throw new StorageError("Spremanje datoteke nije uspjelo. Provjerite privatni bucket documents.");
}

export async function downloadDocumentBytes(storagePath: string): Promise<Buffer> {
  const driver = requireDriver();
  if (driver === "local") {
    try {
      return await downloadLocalDocumentBytes(storagePath);
    } catch {
      throw new StorageError("Datoteka nije dohvaćena iz arhive.");
    }
  }
  const client = storageClient();
  if (!client) throw new StorageError(STORAGE_MISSING_MESSAGE);
  const downloaded = await client.storage.from(DOCUMENT_BUCKET).download(storagePath);
  if (downloaded.error || !downloaded.data) {
    throw new StorageError("Datoteka nije dohvaćena iz arhive.");
  }
  return Buffer.from(await downloaded.data.arrayBuffer());
}

export async function deleteDocumentBytes(storagePath: string): Promise<void> {
  const driver = resolveStorageDriver();
  if (!driver) return;
  if (driver === "local") {
    await deleteLocalDocumentBytes(storagePath);
    return;
  }
  const client = storageClient();
  if (!client) return;
  await client.storage.from(DOCUMENT_BUCKET).remove([storagePath]);
}
