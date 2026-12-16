const POSTGRES_URL = /postgres(?:ql)?:\/\/[^\s'"`<>)]+/gi;

export function redactConnectionStrings(message: string): string {
  return message.replace(POSTGRES_URL, "postgresql://***");
}

export function databaseErrorFields(error: unknown): {
  name: string;
  code?: string;
  clientVersion?: string;
  message: string;
} {
  const record =
    error && typeof error === "object"
      ? (error as { name?: string; message?: string; code?: string; errorCode?: string; clientVersion?: string })
      : undefined;
  const name = error instanceof Error ? error.name : (record?.name ?? "unknown");
  const rawMessage =
    error instanceof Error ? error.message : typeof record?.message === "string" ? record.message : "unknown";
  return {
    name,
    code: record?.errorCode ?? record?.code,
    clientVersion: record?.clientVersion,
    message: redactConnectionStrings(rawMessage),
  };
}

export function logDatabaseError(page: string, error: unknown): void {
  console.error(`[db] ${page}`, databaseErrorFields(error));
}
