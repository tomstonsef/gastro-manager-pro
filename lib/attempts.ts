import "server-only";
import type { AttemptKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ATTEMPT_RETENTION_MS } from "@/lib/lockout";

export async function countRecentFailures(ipHash: string, kind: AttemptKind, windowMs: number) {
  const since = new Date(Date.now() - windowMs);
  return prisma.loginAttempt.count({
    where: { ipHash, kind, success: false, createdAt: { gte: since } },
  });
}

export async function recordAttempt(input: {
  ipHash: string;
  kind: AttemptKind;
  success: boolean;
  userId?: string;
}) {
  await prisma.loginAttempt.create({
    data: {
      ipHash: input.ipHash,
      kind: input.kind,
      success: input.success,
      userId: input.userId,
    },
  });
  await prisma.loginAttempt.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - ATTEMPT_RETENTION_MS) } },
  });
}
