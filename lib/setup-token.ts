import { timingSafeEqual } from "node:crypto";

const MIN_SETUP_TOKEN_LENGTH = 16;

export function setupTokenStatus(env: NodeJS.ProcessEnv = process.env): "off" | "on" | "invalid" {
  const token = env.SETUP_TOKEN?.trim() ?? "";
  if (!token) return "off";
  if (token.length < MIN_SETUP_TOKEN_LENGTH) return "invalid";
  return "on";
}

export function setupTokenMatches(provided: string | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  const status = setupTokenStatus(env);
  if (status === "off") return true;
  if (status === "invalid") return false;
  const expected = Buffer.from(env.SETUP_TOKEN?.trim() ?? "");
  const actual = Buffer.from(provided ?? "");
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}
