import { randomUUID } from "node:crypto";
import {
  claimNextJob,
  markJobCompleted,
  markJobDeadLetter,
  markJobFailedForRetry,
  markJobRunning,
  recordExecutionLog,
  type ClaimedJob,
} from "@job-scheduler/database";
import type { BackoffStrategy } from "@job-scheduler/shared";
import { logger } from "../lib/logger.js";
import { executeJob } from "./execution-engine.js";
import { decideRetryOutcome } from "./retry-decision.js";

export interface ClaimLoopOptions {
  queueIds: string[];
  workerId: string;
  concurrency: number;
  pollIntervalMs: number;
  visibilityTimeoutMs: number;
}

/**
 * Polls for claimable jobs and runs up to `concurrency` of them at once.
 * Concurrency is a simple counted semaphore, not a worker-thread pool:
 * job handlers here are I/O-bound (network calls, DB writes), so Node's
 * event loop already parallelizes them efficiently without the
 * complexity of actual OS threads.
 *
 * Backpressure-aware polling: if a poll tick successfully claims a job,
 * the next tick fires immediately (there might be more work waiting).
 * If a tick claims nothing, the loop backs off to `pollIntervalMs` -
 * this is what keeps an idle worker from hammering the database with
 * claim queries every few milliseconds.
 */
export class ClaimLoop {
  private activeCount = 0;
  private stopped = false;
  private draining = false;
  private pollTimer: NodeJS.Timeout | undefined;
  private readonly inFlight = new Set<Promise<void>>();
  /** Tracks a currently-executing pollTick so drain() can wait for it to finish registering any claim it's mid-way through, before snapshotting inFlight. */
  private currentPollTick: Promise<void> | undefined;

  constructor(private readonly options: ClaimLoopOptions) {}

  start(): void {
    this.scheduleNextPoll(0);
  }

  getActiveCount(): number {
    return this.activeCount;
  }

  /**
   * Stops claiming NEW jobs but lets already-claimed ones keep running.
   * Returns once every in-flight job finishes or `timeoutMs` elapses,
   * whichever comes first (overview: "Graceful Shutdown ... finishes or
   * safely checkpoints its current job instead of abruptly abandoning it").
   *
   * Waits for any poll tick already IN PROGRESS to finish first - without
   * this, a job claimed concurrently with shutdown (already marked CLAIMED
   * in the database, but not yet added to `inFlight`) could be silently
   * abandoned when the process exits, since it would never appear in the
   * snapshot this function awaits.
   */
  async drain(timeoutMs: number): Promise<{ finishedCleanly: boolean; stillRunning: number }> {
    this.draining = true;
    if (this.pollTimer) clearTimeout(this.pollTimer);

    if (this.currentPollTick) {
      await this.currentPollTick;
    }

    const timeout = new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), timeoutMs));
    const allSettled = Promise.allSettled([...this.inFlight]).then(() => "settled" as const);

    const result = await Promise.race([timeout, allSettled]);
    this.stopped = true;

    return { finishedCleanly: result === "settled", stillRunning: this.activeCount };
  }

  private scheduleNextPoll(delayMs: number): void {
    if (this.stopped || this.draining) return;
    this.pollTimer = setTimeout(() => {
      this.currentPollTick = this.pollTick().finally(() => {
        this.currentPollTick = undefined;
      });
    }, delayMs);
  }

  private async pollTick(): Promise<void> {
    if (this.stopped || this.draining) return;

    const availableSlots = this.options.concurrency - this.activeCount;
    let claimedAny = false;

    for (let i = 0; i < availableSlots; i++) {
      const claimToken = randomUUID();
      const job = await claimNextJob(
        this.options.queueIds,
        this.options.workerId,
        claimToken,
        this.options.visibilityTimeoutMs,
      );
      if (!job) break;

      claimedAny = true;
      this.activeCount++;
      const jobPromise = this.runJob(job).finally(() => {
        this.activeCount--;
        this.inFlight.delete(jobPromise);
      });
      this.inFlight.add(jobPromise);
    }

    this.scheduleNextPoll(claimedAny ? 0 : this.options.pollIntervalMs);
  }

  private async runJob(job: ClaimedJob): Promise<void> {
    const log = logger.child({ jobId: job.id, type: job.type, queueId: job.queueId });
    log.info("Job claimed, starting execution");
    await markJobRunning(job.id);

    const attemptNumber = job.attemptCount + 1;
    const startedAt = new Date();

    try {
      await executeJob(job);
      const finishedAt = new Date();
      await markJobCompleted(job.id);
      await recordExecutionLog({
        jobId: job.id,
        workerId: this.options.workerId,
        attemptNumber,
        outcome: "SUCCESS",
        startedAt,
        finishedAt,
      });
      log.info("Job completed successfully");
    } catch (err) {
      const finishedAt = new Date();
      const decision = decideRetryOutcome(
        {
          attemptCount: job.attemptCount,
          maxAttempts: job.maxAttempts,
          backoffStrategy: job.backoffStrategy as BackoffStrategy,
          baseDelayMs: job.baseDelayMs,
          maxDelayMs: job.maxDelayMs,
          retryableErrors: job.retryableErrors,
        },
        err,
      );

      await recordExecutionLog({
        jobId: job.id,
        workerId: this.options.workerId,
        attemptNumber,
        outcome: "FAILURE",
        errorMessage: err instanceof Error ? err.message : String(err),
        ...(err instanceof Error && err.stack ? { errorStack: err.stack } : {}),
        startedAt,
        finishedAt,
      });

      if (decision.outcome === "RETRY") {
        await markJobFailedForRetry(job.id, decision.nextAttemptAt, decision.error, job.attemptCount + 1);
        log.warn({ nextAttemptAt: decision.nextAttemptAt }, "Job failed, scheduled for retry");
      } else {
        await markJobDeadLetter(job.id, decision.reason);
        log.error({ reason: decision.reason }, "Job exhausted retries, moved to Dead Letter Queue");
      }
    }
  }
}
