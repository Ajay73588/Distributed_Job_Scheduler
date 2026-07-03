import { prisma } from "@job-scheduler/database";

export interface AuditEntry {
  organizationId: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
}

/**
 * Single implementation of "write an audit log row", reused by every
 * module's Prisma repository (Projects, Queues, Jobs, ...) rather than
 * each one re-implementing the same prisma.auditLog.create call
 * (overview: "no duplicated logic"). Organizations' repository predates
 * this helper and has its own equivalent, tested implementation - left
 * as-is rather than churned for a cosmetic DRY pass on working code.
 */
export async function recordAuditLog(entry: AuditEntry): Promise<void> {
  await prisma.auditLog.create({
    data: {
      organizationId: entry.organizationId,
      actorId: entry.actorId,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      metadata: entry.metadata,
    },
  });
}
