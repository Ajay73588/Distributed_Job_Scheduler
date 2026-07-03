import {
  applyJitter,
  computeBackoffDelayMs,
  toAppError,
  type BackoffStrategy,
} from "@job-scheduler/shared";

export interface RetryableJobSnapshot {
  attemptCount: number; // attempts BEFORE this one
  maxAttempts: number;
  backoffStrategy: BackoffStrategy;
  baseDelayMs: number;
  maxDelayMs: number;
  retryableErrors: string[];
}

export type RetryDecision =
  | { outcome: "RETRY"; nextAttemptAt: Date; error: string }
  | { outcome: "DEAD_LETTER"; reason: string };

/**
 * Decides whether a failed job attempt should be retried or sent to the
 * Dead Letter Queue. Pure function - no database, no clock mutation
 * beyond reading `now` - so this is fully deterministic and unit
 * testable without any I/O. This is the single most important decision
 * in the whole retry subsystem; keeping it pure and isolated here (rather
 * than inlined into the claim loop) is what makes it exhaustively
 * testable.
 */
export function decideRetryOutcome(
  job: RetryableJobSnapshot,
  error: unknown,
  now: Date = new Date(),
  random: () => number = Math.random,
): RetryDecision {
  const appError = toAppError(error);
  const attemptNumber = job.attemptCount + 1; // the attempt that just failed

  const isRetryableError =
    job.retryableErrors.length > 0 ? job.retryableErrors.includes(appError.code) : appError.retryable;

  if (!isRetryableError) {
    return { outcome: "DEAD_LETTER", reason: `Non-retryable error: ${appError.message}` };
  }

  if (attemptNumber >= job.maxAttempts) {
    return {
      outcome: "DEAD_LETTER",
      reason: `Exhausted all ${job.maxAttempts} attempts. Last error: ${appError.message}`,
    };
  }

  const baseDelay = computeBackoffDelayMs({
    strategy: job.backoffStrategy,
    attemptNumber,
    baseDelayMs: job.baseDelayMs,
    maxDelayMs: job.maxDelayMs,
  });
  const jitteredDelay = applyJitter(baseDelay, random);
  const nextAttemptAt = new Date(now.getTime() + jitteredDelay);

  return { outcome: "RETRY", nextAttemptAt, error: appError.message };
}
