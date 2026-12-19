import { createHmac, timingSafeEqual } from "node:crypto";
import {
  buildSlinavacWebhookPayload,
  truncateWebhookError,
  type SlinavacWebhookPayload,
} from "@/lib/slinavci-rules";

export const SLINAVAC_WEBHOOK_TIMEOUT_MS = 8000;

export type SlinavacWebhookEnv = Record<string, string | undefined>;

export type SlinavacWebhookResult =
  | { ok: true; skipped: true }
  | { ok: true; skipped: false; status: number }
  | { ok: false; error: string };

export function slinavacWebhookUrl(env: SlinavacWebhookEnv = process.env): string {
  return env.SLINAVAC_WEBHOOK_URL?.trim() ?? "";
}

export function slinavacWebhookSecret(env: SlinavacWebhookEnv = process.env): string {
  return env.SLINAVAC_WEBHOOK_SECRET?.trim() ?? "";
}

export function signSlinavacWebhookBody(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

export function slinavacWebhookHeaders(rawBody: string, secret = ""): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (secret) {
    headers.Authorization = `Bearer ${secret}`;
    headers["X-Hub-Signature-256"] = `sha256=${signSlinavacWebhookBody(rawBody, secret)}`;
  }
  return headers;
}

export function webhookSecretMatches(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function bearerToken(header: string | null): string {
  if (!header) return "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? "";
}

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export async function dispatchSlinavacWebhook(
  payload: SlinavacWebhookPayload,
  options: {
    env?: SlinavacWebhookEnv;
    fetchImpl?: FetchLike;
    timeoutMs?: number;
  } = {},
): Promise<SlinavacWebhookResult> {
  const env = options.env ?? process.env;
  const url = slinavacWebhookUrl(env);
  if (!url) return { ok: true, skipped: true };
  const secret = slinavacWebhookSecret(env);
  const rawBody = JSON.stringify(payload);
  const timeoutMs = options.timeoutMs ?? SLINAVAC_WEBHOOK_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await (options.fetchImpl ?? fetch)(url, {
      method: "POST",
      headers: slinavacWebhookHeaders(rawBody, secret),
      body: rawBody,
      signal: controller.signal,
    });
    if (response.status >= 200 && response.status < 300) {
      return { ok: true, skipped: false, status: response.status };
    }
    return { ok: false, error: truncateWebhookError(`Webhook HTTP ${response.status}`, secret ? [secret] : []) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Webhook nije uspio.";
    return { ok: false, error: truncateWebhookError(message, secret ? [secret, url] : [url]) };
  } finally {
    clearTimeout(timer);
  }
}

export { buildSlinavacWebhookPayload };
