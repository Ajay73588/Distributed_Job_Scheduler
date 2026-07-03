import { prisma } from "@job-scheduler/database";
import { JOB_STATUSES, TERMINAL_JOB_STATUSES, type QueueState } from "@job-scheduler/shared";
import { recordAuditLog, type AuditEntry } from "../../lib/audit.js";
import type { QueueEntity, QueueRepository } from "./queues.types.js";

// Derived from shared's JOB_STATUSES/TERMINAL_JOB_STATUSES rather than a
// second hardcoded list, so the two can never silently drift apart.
const NON_TERMINAL_STATUSES = JOB_STATUSES.filter(
  (status) => !TERMINAL_JOB_STATUSES.includes(status),
);

export class PrismaQueueRepository implements QueueRepository {
  async create(
    organizationId: string,
    projectId: string,
    input: { name: string; priority: number; defaultRetryPolicyId: string | null },
  ): Promise<QueueEntity> {
    return prisma.queue.create({
      data: { ...input, projectId, organizationId },
    });
  }

  async findById(projectId: string, queueId: string): Promise<QueueEntity | null> {
    return prisma.queue.findFirst({ where: { id: queueId, projectId, deletedAt: null } });
  }

  async findByName(projectId: string, name: string): Promise<QueueEntity | null> {
    return prisma.queue.findFirst({ where: { projectId, name, deletedAt: null } });
  }

  async list(projectId: string): Promise<QueueEntity[]> {
    return prisma.queue.findMany({ where: { projectId, deletedAt: null }, orderBy: { name: "asc" } });
  }

  async update(
    queueId: string,
    input: Partial<{ name: string; priority: number; defaultRetryPolicyId: string | null }>,
  ): Promise<QueueEntity> {
    return prisma.queue.update({ where: { id: queueId }, data: input });
  }

  async setState(queueId: string, state: QueueState): Promise<QueueEntity> {
    return prisma.queue.update({ where: { id: queueId }, data: { state } });
  }

  async countActiveJobs(queueId: string): Promise<number> {
    return prisma.job.count({ where: { queueId, status: { in: NON_TERMINAL_STATUSES } } });
  }

  async softDelete(queueId: string): Promise<void> {
    await prisma.queue.update({ where: { id: queueId }, data: { deletedAt: new Date() } });
  }

  async writeAuditLog(entry: AuditEntry): Promise<void> {
    await recordAuditLog(entry);
  }
}
