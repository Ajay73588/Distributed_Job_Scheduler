import { ConflictError, NotFoundError } from "@job-scheduler/shared";
import type {
  CreateJobInput,
  JobEntity,
  JobListFilter,
  JobRepository,
  SnapshottedRetryPolicy,
} from "./jobs.types.js";

export interface SubmitJobResult {
  job: JobEntity;
  /** True if an existing job with the same idempotencyKey was returned instead of creating a new one. */
  deduplicated: boolean;
}

export class JobService {
  constructor(private readonly repo: JobRepository) {}

  async submit(
    actorUserId: string,
    organizationId: string,
    projectId: string,
    queueId: string,
    input: CreateJobInput,
    retryPolicy: SnapshottedRetryPolicy,
  ): Promise<SubmitJobResult> {
    if (input.idempotencyKey) {
      const existing = await this.repo.findExistingByIdempotencyKey(queueId, input.idempotencyKey);
      if (existing) {
        // Idempotent submission: the caller retried a request (e.g. after
        // a network timeout on their end) - returning the ALREADY-CREATED
        // job, not an error, is what makes the idempotency key useful.
        return { job: existing, deduplicated: true };
      }
    }

    const job = await this.repo.create(organizationId, projectId, queueId, input, retryPolicy);

    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "job.submitted",
      targetType: "Job",
      targetId: job.id,
      metadata: { type: input.type, queueId },
    });

    return { job, deduplicated: false };
  }

  async getById(organizationId: string, jobId: string): Promise<JobEntity> {
    const job = await this.repo.findById(organizationId, jobId);
    if (!job) throw new NotFoundError("Job", jobId);
    return job;
  }

  async list(queueId: string, filter: JobListFilter): Promise<JobEntity[]> {
    return this.repo.listByQueue(queueId, filter);
  }

  async cancel(actorUserId: string, organizationId: string, jobId: string): Promise<JobEntity> {
    const job = await this.getById(organizationId, jobId);

    // Only jobs that haven't started executing can be cancelled through
    // this API. A RUNNING job is inside a worker's process right now -
    // safely stopping it requires worker-side cooperation (checking a
    // cancellation flag between steps), which is out of this milestone's
    // scope; attempting to cancel it here would just be a lie the database
    // tells while the worker keeps running unaware.
    if (job.status !== "QUEUED" && job.status !== "SCHEDULED") {
      throw new ConflictError(
        `Cannot cancel a job in status "${job.status}" - only QUEUED or SCHEDULED jobs can be cancelled`,
      );
    }

    await this.repo.cancel(jobId, actorUserId);
    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "job.cancelled",
      targetType: "Job",
      targetId: jobId,
    });

    return this.getById(organizationId, jobId);
  }

  async requeueFromDeadLetter(
    actorUserId: string,
    organizationId: string,
    jobId: string,
  ): Promise<JobEntity> {
    const job = await this.getById(organizationId, jobId);
    if (job.status !== "DEAD_LETTER") {
      throw new ConflictError(`Job is not in the Dead Letter Queue (current status: "${job.status}")`);
    }

    await this.repo.requeueDeadLetterJob(jobId);
    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "job.requeued_from_dlq",
      targetType: "Job",
      targetId: jobId,
    });

    return this.getById(organizationId, jobId);
  }

  async acknowledgeDeadLetter(
    actorUserId: string,
    organizationId: string,
    jobId: string,
    resolutionNote?: string,
  ): Promise<void> {
    const job = await this.getById(organizationId, jobId);
    if (job.status !== "DEAD_LETTER") {
      throw new ConflictError(`Job is not in the Dead Letter Queue (current status: "${job.status}")`);
    }

    await this.repo.acknowledgeDeadLetterJob(jobId, resolutionNote);
    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "job.dlq_acknowledged",
      targetType: "Job",
      targetId: jobId,
      metadata: { resolutionNote },
    });
  }
}
