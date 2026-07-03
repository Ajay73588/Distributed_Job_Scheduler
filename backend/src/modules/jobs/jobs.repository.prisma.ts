import { Prisma, prisma } from "@job-scheduler/database";
import { recordAuditLog, type AuditEntry } from "../../lib/audit.js";
import type {
  CreateJobInput,
  JobEntity,
  JobListFilter,
  JobRepository,
  SnapshottedRetryPolicy,
} from "./jobs.types.js";

/**
 * Backend's Prisma-backed JobRepository. Deliberately narrow - see the
 * comment on the JobRepository interface in jobs.types.ts for why claim/
 * execution operations are NOT here (they live in
 * @job-scheduler/database's job-execution module, used by the worker).
 */
export class PrismaJobRepository implements JobRepository {
  async create(
    organizationId: string,
    projectId: string,
    queueId: string,
    input: CreateJobInput,
    retryPolicy: SnapshottedRetryPolicy,
  ): Promise<JobEntity> {
    const scheduledAt = input.scheduledAt ?? new Date();
    // Matches the documented Job Lifecycle state machine (DATABASE_DESIGN.md):
    // a job scheduled for the future starts in SCHEDULED, not QUEUED, and
    // the Scheduler's sweep (backend/src/scheduler) promotes it to QUEUED
    // once its time arrives. A job with no future delay is immediately QUEUED.
    const initialStatus = scheduledAt.getTime() > Date.now() ? "SCHEDULED" : "QUEUED";

    return prisma.job.create({
      data: {
        type: input.type,
        payload: input.payload as Prisma.InputJsonValue,
        status: initialStatus,
        priority: input.priority ?? 0,
        scheduledAt,
        idempotencyKey: input.idempotencyKey,
        batchId: input.batchId,
        queueId,
        organizationId,
        projectId,
        maxAttempts: retryPolicy.maxAttempts,
        backoffStrategy: retryPolicy.backoffStrategy,
        baseDelayMs: retryPolicy.baseDelayMs,
        maxDelayMs: retryPolicy.maxDelayMs,
        retryableErrors: retryPolicy.retryableErrors,
      },
    });
  }

  async findExistingByIdempotencyKey(queueId: string, idempotencyKey: string): Promise<JobEntity | null> {
    return prisma.job.findUnique({ where: { queueId_idempotencyKey: { queueId, idempotencyKey } } });
  }

  async findById(organizationId: string, jobId: string): Promise<JobEntity | null> {
    return prisma.job.findFirst({ where: { id: jobId, organizationId } });
  }

  async listByQueue(queueId: string, filter: JobListFilter): Promise<JobEntity[]> {
    return prisma.job.findMany({
      where: {
        queueId,
        ...(filter.status ? { status: filter.status } : {}),
        ...(filter.type ? { type: filter.type } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: filter.limit,
      ...(filter.cursor ? { cursor: { id: filter.cursor }, skip: 1 } : {}),
    });
  }

  async cancel(jobId: string, cancelledById: string): Promise<void> {
    await prisma.job.update({
      where: { id: jobId },
      data: { status: "CANCELLED", cancelledById, cancelledAt: new Date() },
    });
  }

  async requeueDeadLetterJob(jobId: string): Promise<void> {
    await prisma.$transaction([
      prisma.job.update({
        where: { id: jobId },
        data: {
          status: "QUEUED",
          attemptCount: 0,
          scheduledAt: new Date(),
          lastError: null,
          claimToken: null,
          claimedByWorkerId: null,
          claimedAt: null,
          lockedUntil: null,
        },
      }),
      prisma.deadLetterEntry.update({
        where: { jobId },
        data: { resolved: true, resolvedAt: new Date(), resolutionNote: "Requeued for another attempt" },
      }),
    ]);
  }

  async acknowledgeDeadLetterJob(jobId: string, resolutionNote?: string): Promise<void> {
    await prisma.deadLetterEntry.update({
      where: { jobId },
      data: { resolved: true, resolvedAt: new Date(), resolutionNote },
    });
  }

  async writeAuditLog(entry: AuditEntry): Promise<void> {
    await recordAuditLog(entry);
  }
}
