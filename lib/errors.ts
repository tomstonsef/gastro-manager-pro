import { Prisma } from "@prisma/client";
import { AuthSecretError } from "@/lib/auth-secret";

export { databaseErrorFields, logDatabaseError, redactConnectionStrings } from "@/lib/db-log";

const CONNECTION_CODES = new Set(["P1000", "P1001", "P1002", "P1017"]);

export function isDatabaseUnavailable(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientInitializationError) return true;
  if (error instanceof Prisma.PrismaClientKnownRequestError) return CONNECTION_CODES.has(error.code);
  return false;
}

export function isAuthSecretError(error: unknown): boolean {
  return error instanceof AuthSecretError;
}

export function safeErrorLog(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) return `${error.name} ${error.code}`;
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return `${error.name} ${error.errorCode ?? ""}`.trim();
  }
  if (error instanceof AuthSecretError) return error.message;
  if (error instanceof Error) return error.name;
  return "unknown";
}
