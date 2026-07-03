import { randomUUID } from "node:crypto";
import type { AuditEntry } from "../../lib/audit.js";
import type {
  CreateJobInput,
  JobEntity,
  JobListFilter,
  JobRepository,
  SnapshottedRetryPolicy,
} from "../../modules/jobs/jobs.types.js";

export class FakeJobRepository implements JobRepository {
  private jobs = new Map<string, JobEntity>();
  private byIdempotencyKey = new Map<string, string>(); // `${queueId}:${key}` -> jobId
  auditLog: AuditEntry[] = [];

  async create(
    organizationId: string,
    projectId: string,
    queueId: string,
    input: CreateJobInput,
    retryPolicy: SnapshottedRetryPolicy,
  ): Promise<JobEntity> {
    const now = new Date();
    const scheduledAt = input.scheduledAt ?? now;
    const job: JobEntity = {
      id: randomUUID(),
      type: input.type,
      payload: input.payload,
      status: scheduledAt.getTime() > now.getTime() ? "SCHEDULED" : "QUEUED",
      priority: input.priority ?? 0,
      maxAttempts: retryPolicy.maxAttempts,
      attemptCount: 0,
      backoffStrategy: retryPolicy.backoffStrategy,
      baseDelayMs: retryPolicy.baseDelayMs,
      maxDelayMs: retryPolicy.maxDelayMs,
      retryableErrors: retryPolicy.retryableErrors,
      scheduledAt,
      claimToken: null,
      claimedAt: null,
      claimedByWorkerId: null,
      lockedUntil: null,
      idempotencyKey: input.idempotencyKey ?? null,
      startedAt: null,
      completedAt: null,
      lastError: null,
      cancelledById: null,
      cancelledAt: null,
      queueId,
      organizationId,
      projectId,
      batchId: input.batchId ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.jobs.set(job.id, job);
    if (input.idempotencyKey) {
      this.byIdempotencyKey.set(`${queueId}:${input.idempotencyKey}`, job.id);
    }
    return job;
  }

  async findExistingByIdempotencyKey(queueId: string, idempotencyKey: string): Promise<JobEntity | null> {
    const jobId = this.byIdempotencyKey.get(`${queueId}:${idempotencyKey}`);
    return jobId ? (this.jobs.get(jobId) ?? null) : null;
  }

  async findById(organizationId: string, jobId: string): Promise<JobEntity | null> {
    const job = this.jobs.get(jobId);
    return job && job.organizationId === organizationId ? job : null;
  }

  async listByQueue(queueId: string, filter: JobListFilter): Promise<JobEntity[]> {
    return [...this.jobs.values()]
      .filter((j) => j.queueId === queueId)
      .filter((j) => !filter.status || j.status === filter.status)
      .filter((j) => !filter.type || j.type === filter.type)
      .slice(0, filter.limit);
  }

  async cancel(jobId: string, cancelledById: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (job) {
      this.jobs.set(jobId, { ...job, status: "CANCELLED", cancelledById, cancelledAt: new Date() });
    }
  }

  async requeueDeadLetterJob(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (job) {
      this.jobs.set(jobId, {
        ...job,
        status: "QUEUED",
        attemptCount: 0,
        scheduledAt: new Date(),
        lastError: null,
      });
    }
  }

  async acknowledgeDeadLetterJob(): Promise<void> {
    // No observable job-row state change - fake is a no-op here by design.
  }

  async writeAuditLog(entry: AuditEntry): Promise<void> {
    this.auditLog.push(entry);
  }

  // --- Test-only helpers below: NOT part of JobRepository. They let tests
  // put a job into a given state directly, mirroring what the worker
  // (via @job-scheduler/database's job-execution module) would otherwise
  // do to it. ---

  async markRunning(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (job) this.jobs.set(jobId, { ...job, status: "RUNNING", startedAt: new Date() });
  }

  async markDeadLetter(jobId: string, reason: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (job) this.jobs.set(jobId, { ...job, status: "DEAD_LETTER", lastError: reason });
  }
}
