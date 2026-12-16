export const MIN_AUTH_SECRET_LENGTH = 32;

const DEV_FALLBACK = "development-only-secret-change-this-32";

const PUBLIC_PLACEHOLDERS = new Set([
  "replace-with-a-long-random-secret-at-least-32-characters",
  DEV_FALLBACK,
]);

export class AuthSecretError extends Error {
  constructor(message = "AUTH_SECRET must contain at least 32 characters.") {
    super(message);
    this.name = "AuthSecretError";
  }
}

/**
 * Reads AUTH_SECRET only when called. Importing this module must not throw:
 * Next.js evaluates server modules during `next build`, and that build runs
 * with NODE_ENV=production. A top-level throw fails the Vercel build whenever
 * the variable is missing from the build environment, even if it would have
 * been present at runtime.
 */
export function resolveAuthSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.AUTH_SECRET?.trim() ?? "";
  const production = env.NODE_ENV === "production";
  const usable = secret.length >= MIN_AUTH_SECRET_LENGTH && !PUBLIC_PLACEHOLDERS.has(secret);
  if (usable) return secret;
  if (production) {
    if (PUBLIC_PLACEHOLDERS.has(secret)) {
      throw new AuthSecretError(
        "AUTH_SECRET is still a public example. Generate a unique random secret of at least 32 characters.",
      );
    }
    throw new AuthSecretError();
  }
  return DEV_FALLBACK;
}
