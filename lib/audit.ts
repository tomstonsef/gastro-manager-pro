import "server-only";
import { prisma } from "@/lib/prisma";

const SECRET_PATTERN = /\b(pin|oib|lozink|password|token|secret)\b/i;

export async function writeAudit(
  actor: { id: string; companyId: string },
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
) {
  const safeSummary = SECRET_PATTERN.test(summary) ? `${action} · ${entityType}` : summary.slice(0, 500);
  await prisma.auditLog.create({
    data: {
      companyId: actor.companyId,
      actorId: actor.id,
      action,
      entityType,
      entityId,
      summary: safeSummary,
    },
  });
}
