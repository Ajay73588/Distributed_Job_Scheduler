import type { BackoffStrategy, JobStatus } from "@job-scheduler/shared";
import type { AuditEntry } from "../../lib/audit.js";

export interface JobEntity {
  id: string;
  type: string;
  payload: unknown;
  status: JobStatus;
  priority: number;
  maxAttempts: number;
  attemptCount: number;
  backoffStrategy: BackoffStrategy;
  baseDelayMs: number;
  maxDelayMs: number;
  retryableErrors: string[];
  scheduledAt: Date;
  claimToken: string | null;
  claimedAt: Date | null;
  claimedByWorkerId: string | null;
  lockedUntil: Date | null;
  idempotencyKey: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  lastError: string | null;
  cancelledById: string | null;
  cancelledAt: Date | null;
  queueId: string;
  organizationId: string;
  projectId: string;
  batchId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateJobInput {
  type: string;
  payload: unknown;
  priority?: number;
  scheduledAt?: Date;
  idempotencyKey?: string;
  batchId?: string;
}

/** The retry-policy values a Job snapshots at creation time - see DATABASE_DESIGN.md Decision 2. */
export interface SnapshottedRetryPolicy {
  maxAttempts: number;
  backoffStrategy: BackoffStrategy;
  baseDelayMs: number;
  maxDelayMs: number;
  retryableErrors: string[];
}

export interface JobListFilter {
  status?: JobStatus;
  type?: string;
  limit: number;
  cursor?: string;
}

export interface JobRepository {
  create(
    organizationId: string,
    projectId: string,
    queueId: string,
    input: CreateJobInput,
    retryPolicy: SnapshottedRetryPolicy,
  ): Promise<JobEntity>;

  findExistingByIdempotencyKey(queueId: string, idempotencyKey: string): Promise<JobEntity | null>;
  findById(organizationId: string, jobId: string): Promise<JobEntity | null>;
  listByQueue(queueId: string, filter: JobListFilter): Promise<JobEntity[]>;
  cancel(jobId: string, cancelledById: string): Promise<void>;

  /** Requeues a dead-lettered job as a fresh attempt cycle (overview: "Retry Failed Jobs" from the dashboard). */
  requeueDeadLetterJob(jobId: string): Promise<void>;
  /** Marks a dead-lettered job as investigated/resolved WITHOUT requeueing it. */
  acknowledgeDeadLetterJob(jobId: string, resolutionNote?: string): Promise<void>;

  writeAuditLog(entry: AuditEntry): Promise<void>;
}

/**
 * claimNextJob, markRunning, markCompleted, markFailedForRetry,
 * markDeadLetter, and reclaimExpiredClaims are DELIBERATELY NOT part of
 * this interface - backend's HTTP API never calls them. Those are purely
 * worker-side operations (claiming, executing, retrying) and live in
 * @job-scheduler/database's job-execution module instead, imported
 * directly by the worker package. Interface Segregation: a repository
 * interface should only expose what its actual consumer calls.
 */

/** Sane defaults applied when a queue has no defaultRetryPolicy configured. */
export const DEFAULT_RETRY_POLICY: SnapshottedRetryPolicy = {
  maxAttempts: 5,
  backoffStrategy: "EXPONENTIAL",
  baseDelayMs: 1000,
  maxDelayMs: 300_000,
  retryableErrors: [],
};
