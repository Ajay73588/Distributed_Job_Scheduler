import { beforeEach, describe, expect, it, vi } from "vitest";

// Mocked BEFORE importing ClaimLoop, since ClaimLoop imports these at
// module load time - vi.mock is hoisted by vitest to run first.
vi.mock("@job-scheduler/database", () => ({
  claimNextJob: vi.fn(),
  markJobRunning: vi.fn().mockResolvedValue(undefined),
  markJobCompleted: vi.fn().mockResolvedValue(undefined),
  markJobFailedForRetry: vi.fn().mockResolvedValue(undefined),
  markJobDeadLetter: vi.fn().mockResolvedValue(undefined),
  recordExecutionLog: vi.fn().mockResolvedValue(undefined),
}));

const database = await import("@job-scheduler/database");
const { ClaimLoop } = await import("../core/claim-loop.js");
const { registerJobHandler, clearJobHandlers } = await import("../handlers/registry.js");

function makeJob(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: `job-${Math.random()}`,
    type: "test-type",
    payload: {},
    status: "CLAIMED",
    priority: 0,
    maxAttempts: 3,
    attemptCount: 0,
    backoffStrategy: "FIXED",
    baseDelayMs: 100,
    maxDelayMs: 1000,
    retryableErrors: [],
    queueId: "queue-1",
    organizationId: "org-1",
    projectId: "project-1",
    claimToken: "token",
    claimedByWorkerId: "worker-1",
    lockedUntil: new Date(Date.now() + 60_000),
    ...overrides,
  };
}

describe("ClaimLoop", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearJobHandlers();
  });

  it("respects the concurrency limit - never runs more than N jobs at once", async () => {
    let concurrentCount = 0;
    let maxObservedConcurrency = 0;
    const releaseSignals: Array<() => void> = [];

    registerJobHandler("test-type", async () => {
      concurrentCount++;
      maxObservedConcurrency = Math.max(maxObservedConcurrency, concurrentCount);
      await new Promise<void>((resolve) => releaseSignals.push(resolve));
      concurrentCount--;
    });

    const jobQueue = [makeJob(), makeJob(), makeJob(), makeJob(), makeJob()];
    vi.mocked(database.claimNextJob).mockImplementation(async () => jobQueue.shift() ?? null);

    const loop = new ClaimLoop({
      queueIds: ["queue-1"],
      workerId: "worker-1",
      concurrency: 2,
      pollIntervalMs: 10,
      visibilityTimeoutMs: 60_000,
    });
    loop.start();

    // Give the loop time to claim and start jobs up to its concurrency limit.
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(loop.getActiveCount()).toBeLessThanOrEqual(2);
    expect(maxObservedConcurrency).toBeLessThanOrEqual(2);

    // Release everything so the test doesn't hang.
    releaseSignals.forEach((release) => release());
    await loop.drain(1000);
  });

  it("marks a job completed when its handler succeeds", async () => {
    registerJobHandler("test-type", async () => {});
    const job = makeJob();
    vi.mocked(database.claimNextJob).mockResolvedValueOnce(job).mockResolvedValue(null);

    const loop = new ClaimLoop({
      queueIds: ["queue-1"],
      workerId: "worker-1",
      concurrency: 1,
      pollIntervalMs: 10,
      visibilityTimeoutMs: 60_000,
    });
    loop.start();
    await new Promise((resolve) => setTimeout(resolve, 5)); // let the first poll tick claim the job
    await loop.drain(1000);

    expect(database.markJobCompleted).toHaveBeenCalledWith(job.id);
    expect(database.markJobFailedForRetry).not.toHaveBeenCalled();
  });

  it("records an ExecutionLog entry with outcome SUCCESS on a successful attempt", async () => {
    registerJobHandler("test-type", async () => {});
    const job = makeJob();
    vi.mocked(database.claimNextJob).mockResolvedValueOnce(job).mockResolvedValue(null);

    const loop = new ClaimLoop({
      queueIds: ["queue-1"],
      workerId: "worker-1",
      concurrency: 1,
      pollIntervalMs: 10,
      visibilityTimeoutMs: 60_000,
    });
    loop.start();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await loop.drain(1000);

    expect(database.recordExecutionLog).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: job.id, workerId: "worker-1", outcome: "SUCCESS", attemptNumber: 1 }),
    );
  });

  it("records an ExecutionLog entry with outcome FAILURE, including the error message, on a failed attempt", async () => {
    registerJobHandler("test-type", async () => {
      throw new Error("boom");
    });
    const job = makeJob({ maxAttempts: 5 });
    vi.mocked(database.claimNextJob).mockResolvedValueOnce(job).mockResolvedValue(null);

    const loop = new ClaimLoop({
      queueIds: ["queue-1"],
      workerId: "worker-1",
      concurrency: 1,
      pollIntervalMs: 10,
      visibilityTimeoutMs: 60_000,
    });
    loop.start();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await loop.drain(1000);

    expect(database.recordExecutionLog).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: job.id, outcome: "FAILURE", errorMessage: "boom" }),
    );
  });

  it("marks a job for retry when its handler throws a retryable error", async () => {
    registerJobHandler("test-type", async () => {
      throw new Error("simulated transient failure");
    });
    const job = makeJob({ maxAttempts: 5 }); // not exhausted yet
    vi.mocked(database.claimNextJob).mockResolvedValueOnce(job).mockResolvedValue(null);

    const loop = new ClaimLoop({
      queueIds: ["queue-1"],
      workerId: "worker-1",
      concurrency: 1,
      pollIntervalMs: 10,
      visibilityTimeoutMs: 60_000,
    });
    loop.start();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await loop.drain(1000);

    expect(database.markJobFailedForRetry).toHaveBeenCalled();
    expect(database.markJobDeadLetter).not.toHaveBeenCalled();
  });

  it("marks a job DEAD_LETTER when retries are exhausted", async () => {
    registerJobHandler("test-type", async () => {
      throw new Error("still failing");
    });
    const job = makeJob({ maxAttempts: 1, attemptCount: 0 }); // this IS the last attempt
    vi.mocked(database.claimNextJob).mockResolvedValueOnce(job).mockResolvedValue(null);

    const loop = new ClaimLoop({
      queueIds: ["queue-1"],
      workerId: "worker-1",
      concurrency: 1,
      pollIntervalMs: 10,
      visibilityTimeoutMs: 60_000,
    });
    loop.start();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await loop.drain(1000);

    expect(database.markJobDeadLetter).toHaveBeenCalled();
  });

  it("drain() waits for in-flight jobs before resolving", async () => {
    let jobFinished = false;
    registerJobHandler("test-type", async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      jobFinished = true;
    });
    const job = makeJob();
    vi.mocked(database.claimNextJob).mockResolvedValueOnce(job).mockResolvedValue(null);

    const loop = new ClaimLoop({
      queueIds: ["queue-1"],
      workerId: "worker-1",
      concurrency: 1,
      pollIntervalMs: 10,
      visibilityTimeoutMs: 60_000,
    });
    loop.start();
    await new Promise((resolve) => setTimeout(resolve, 5)); // let it claim the job

    const result = await loop.drain(1000);
    expect(jobFinished).toBe(true);
    expect(result.finishedCleanly).toBe(true);
  });

  it("drain() reports an incomplete finish if the timeout is hit first", async () => {
    registerJobHandler("test-type", async () => {
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    const job = makeJob();
    vi.mocked(database.claimNextJob).mockResolvedValueOnce(job).mockResolvedValue(null);

    const loop = new ClaimLoop({
      queueIds: ["queue-1"],
      workerId: "worker-1",
      concurrency: 1,
      pollIntervalMs: 10,
      visibilityTimeoutMs: 60_000,
    });
    loop.start();
    await new Promise((resolve) => setTimeout(resolve, 5));

    const result = await loop.drain(30); // much shorter than the 500ms job
    expect(result.finishedCleanly).toBe(false);
  });
});
