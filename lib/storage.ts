import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const DOCUMENT_BUCKET = "documents";

export function storageConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

export function storageClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const STORAGE_MISSING_MESSAGE =
  "Arhiva datoteka još nije povezana. U Vercelu postavite SUPABASE_URL i SUPABASE_SERVICE_ROLE_KEY, te u Supabaseu privatni bucket documents.";
