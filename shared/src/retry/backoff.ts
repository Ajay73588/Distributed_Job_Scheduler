import type { BackoffStrategy } from "../contracts/enums.js";

export interface BackoffParams {
  strategy: BackoffStrategy;
  attemptNumber: number; // 1-indexed: the attempt that just failed
  baseDelayMs: number;
  maxDelayMs: number;
}

/**
 * Computes the delay before the NEXT retry attempt, given the attempt that
 * just failed. Pure function, no I/O, no randomness by default — this is
 * the single source of truth for retry timing, used by:
 *   - worker's Retry Manager, to schedule the actual re-enqueue
 *   - the dashboard, to display "retries in ~Xs" without duplicating logic
 *
 * Jitter is applied by the caller via `applyJitter`, kept as a separate
 * step so this function stays deterministic and trivially testable.
 */
export function computeBackoffDelayMs(params: BackoffParams): number {
  const { strategy, attemptNumber, baseDelayMs, maxDelayMs } = params;

  if (attemptNumber < 1) {
    throw new RangeError(`attemptNumber must be >= 1, received ${attemptNumber}`);
  }

  let delay: number;
  switch (strategy) {
    case "FIXED":
      delay = baseDelayMs;
      break;
    case "LINEAR":
      delay = baseDelayMs * attemptNumber;
      break;
    case "EXPONENTIAL":
      delay = baseDelayMs * 2 ** (attemptNumber - 1);
      break;
    default: {
      // Exhaustiveness check: if BackoffStrategy grows a new member, this
      // file fails to compile until it's handled here.
      const _exhaustive: never = strategy;
      throw new Error(`Unhandled backoff strategy: ${String(_exhaustive)}`);
    }
  }

  return Math.min(delay, maxDelayMs);
}

/**
 * Adds "full jitter" (per AWS's well-known backoff-and-jitter guidance) to
 * a computed delay, spreading retries out so many jobs failing at once
 * don't all retry at the exact same instant and hammer the downstream
 * dependency again — directly addressing the overview's "Retry Storms"
 * engineering challenge.
 */
export function applyJitter(delayMs: number, random: () => number = Math.random): number {
  return Math.floor(random() * delayMs);
}
