import { describe, expect, it } from "vitest";
import { decideRetryOutcome, type RetryableJobSnapshot } from "../core/retry-decision.js";

const baseJob: RetryableJobSnapshot = {
  attemptCount: 0,
  maxAttempts: 3,
  backoffStrategy: "FIXED",
  baseDelayMs: 1000,
  maxDelayMs: 60_000,
  retryableErrors: [],
};

describe("decideRetryOutcome", () => {
  it("retries a generic Error (default classification is retryable)", () => {
    const decision = decideRetryOutcome(baseJob, new Error("ECONNRESET"));
    expect(decision.outcome).toBe("RETRY");
  });

  it("sends to DEAD_LETTER once maxAttempts is reached", () => {
    const jobOnLastAttempt = { ...baseJob, attemptCount: 2 }; // this would be attempt #3 of 3
    const decision = decideRetryOutcome(jobOnLastAttempt, new Error("still failing"));
    expect(decision.outcome).toBe("DEAD_LETTER");
    if (decision.outcome === "DEAD_LETTER") {
      expect(decision.reason).toMatch(/Exhausted all 3 attempts/);
    }
  });

  it("retries right up to but not including the final attempt", () => {
    const jobOnSecondToLast = { ...baseJob, attemptCount: 1 }; // this would be attempt #2 of 3
    const decision = decideRetryOutcome(jobOnSecondToLast, new Error("transient"));
    expect(decision.outcome).toBe("RETRY");
  });

  it("respects a non-retryable AppError (e.g. FatalJobError) even on the first attempt", async () => {
    const { FatalJobError } = await import("@job-scheduler/shared");
    const decision = decideRetryOutcome(baseJob, new FatalJobError("malformed payload"));
    expect(decision.outcome).toBe("DEAD_LETTER");
    if (decision.outcome === "DEAD_LETTER") {
      expect(decision.reason).toMatch(/Non-retryable/);
    }
  });

  it("respects an explicit retryableErrors allow-list, ignoring the error's own .retryable flag", async () => {
    const { TransientError } = await import("@job-scheduler/shared");
    const restrictedJob: RetryableJobSnapshot = { ...baseJob, retryableErrors: ["RATE_LIMITED"] };

    // TransientError.retryable is true by default, but it's NOT in this
    // job's allow-list, so it must be treated as non-retryable here.
    const decision = decideRetryOutcome(restrictedJob, new TransientError("some transient failure"));
    expect(decision.outcome).toBe("DEAD_LETTER");
  });

  it("allows an error whose code IS in the retryableErrors allow-list", async () => {
    const { RateLimitError } = await import("@job-scheduler/shared");
    const restrictedJob: RetryableJobSnapshot = {
      ...baseJob,
      maxAttempts: 5,
      retryableErrors: ["RATE_LIMITED"],
    };
    const decision = decideRetryOutcome(restrictedJob, new RateLimitError("slow down"));
    expect(decision.outcome).toBe("RETRY");
  });

  it("computes nextAttemptAt using the job's own backoff parameters", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const decision = decideRetryOutcome(baseJob, new Error("x"), now, () => 0.5);
    expect(decision.outcome).toBe("RETRY");
    if (decision.outcome === "RETRY") {
      // FIXED strategy, baseDelayMs=1000, jitter factor 0.5 -> 500ms added
      expect(decision.nextAttemptAt.getTime()).toBe(now.getTime() + 500);
    }
  });

  it("EXPONENTIAL backoff grows with attempt number", () => {
    const exponentialJob: RetryableJobSnapshot = {
      ...baseJob,
      maxAttempts: 10,
      backoffStrategy: "EXPONENTIAL",
      baseDelayMs: 1000,
      maxDelayMs: 1_000_000,
    };
    const now = new Date("2026-01-01T00:00:00.000Z");
    const noJitter = () => 0.999999; // approx full delay, no meaningful jitter reduction

    const firstFailure = decideRetryOutcome(
      { ...exponentialJob, attemptCount: 0 },
      new Error("x"),
      now,
      noJitter,
    );
    const thirdFailure = decideRetryOutcome(
      { ...exponentialJob, attemptCount: 2 },
      new Error("x"),
      now,
      noJitter,
    );

    expect(firstFailure.outcome).toBe("RETRY");
    expect(thirdFailure.outcome).toBe("RETRY");
    if (firstFailure.outcome === "RETRY" && thirdFailure.outcome === "RETRY") {
      const firstDelay = firstFailure.nextAttemptAt.getTime() - now.getTime();
      const thirdDelay = thirdFailure.nextAttemptAt.getTime() - now.getTime();
      expect(thirdDelay).toBeGreaterThan(firstDelay);
    }
  });

  it("never produces a delay exceeding maxDelayMs even at high attempt counts", () => {
    const job: RetryableJobSnapshot = {
      ...baseJob,
      attemptCount: 19,
      maxAttempts: 30,
      backoffStrategy: "EXPONENTIAL",
      baseDelayMs: 1000,
      maxDelayMs: 30_000,
    };
    const now = new Date();
    const decision = decideRetryOutcome(job, new Error("x"), now, () => 0.999999);
    expect(decision.outcome).toBe("RETRY");
    if (decision.outcome === "RETRY") {
      const delay = decision.nextAttemptAt.getTime() - now.getTime();
      expect(delay).toBeLessThanOrEqual(30_000);
    }
  });
});
