import { Prisma, prisma } from "../client.js";

/**
 * These operations are used exclusively by the worker process (claiming,
 * executing, retrying, reclaiming crashed jobs) - they live here in
 * @job-scheduler/database, NOT in backend's jobs module, because worker
 * and backend are siblings in the workspace graph (neither depends on the
 * other; both depend on database and shared). This is the one place both
 * can reach the exact same claim implementation without duplicating the
 * concurrency-critical SQL.
 */

export interface ClaimedJob {
  id: string;
  type: string;
  payload: unknown;
  status: string;
  priority: number;
  maxAttempts: number;
  attemptCount: number;
  backoffStrategy: string;
  baseDelayMs: number;
  maxDelayMs: number;
  retryableErrors: string[];
  queueId: string;
  organizationId: string;
  projectId: string;
  claimToken: string | null;
  claimedByWorkerId: string | null;
  lockedUntil: Date | null;
}

/**
 * THE atomic claim operation. See DATABASE_DESIGN.md for the full design
 * rationale. Summary: a CTE selects the single highest-priority eligible
 * job across the given queues using FOR UPDATE SKIP LOCKED (so concurrent
 * claims from other workers never block each other - they just skip rows
 * already being claimed elsewhere), then a single UPDATE...FROM...RETURNING
 * claims exactly that row. The row-selection and the state mutation
 * happen inside ONE statement, so there is no window where two workers
 * could observe the same "unclaimed" job and both attempt to claim it.
 *
 * NOTE: reviewed for correctness but not executed against a live
 * Postgres instance while building this project (sandboxed dev
 * environment, see database/migrations/README.md). Run
 * backend/src/__tests__/jobs-claim.integration.test.ts against a real
 * database (TEST_DATABASE_URL) before relying on this in production.
 */
export async function claimNextJob(
  queueIds: string[],
  workerId: string,
  claimToken: string,
  visibilityTimeoutMs: number,
): Promise<ClaimedJob | null> {
  if (queueIds.length === 0) return null;

  const lockedUntil = new Date(Date.now() + visibilityTimeoutMs);

  const rows = await prisma.$queryRaw<ClaimedJob[]>(Prisma.sql`
    WITH next_job AS (
      SELECT j.id
      FROM jobs j
      INNER JOIN queues q ON q.id = j."queueId"
      WHERE j."queueId" IN (${Prisma.join(queueIds)})
        AND j.status = 'QUEUED'
        AND j."scheduledAt" <= now()
        AND q.state = 'ACTIVE'
        AND q."deletedAt" IS NULL
      ORDER BY q.priority DESC, j.priority DESC, j."scheduledAt" ASC
      FOR UPDATE OF j SKIP LOCKED
      LIMIT 1
    )
    UPDATE jobs
    SET status = 'CLAIMED',
        "claimedByWorkerId" = ${workerId},
        "claimToken" = ${claimToken},
        "claimedAt" = now(),
        "lockedUntil" = ${lockedUntil},
        "updatedAt" = now()
    FROM next_job
    WHERE jobs.id = next_job.id
    RETURNING jobs.*;
  `);

  return rows[0] ?? null;
}

export async function markJobRunning(jobId: string): Promise<void> {
  await prisma.job.update({
    where: { id: jobId },
    data: { status: "RUNNING", startedAt: new Date() },
  });
}

export async function markJobCompleted(jobId: string): Promise<void> {
  await prisma.job.update({
    where: { id: jobId },
    data: { status: "COMPLETED", completedAt: new Date(), claimToken: null, lockedUntil: null },
  });
}

export async function markJobFailedForRetry(
  jobId: string,
  nextAttemptAt: Date,
  error: string,
  incrementedAttemptCount: number,
): Promise<void> {
  await prisma.job.update({
    where: { id: jobId },
    data: {
      // The queryable state that matters for re-claiming is QUEUED again;
      // "RETRYING" is a transient label surfaced via logs/events rather
      // than a resting DB status - see PROJECT_OVERVIEW's Job Lifecycle.
      status: "QUEUED",
      scheduledAt: nextAttemptAt,
      lastError: error,
      attemptCount: incrementedAttemptCount,
      claimToken: null,
      claimedByWorkerId: null,
      claimedAt: null,
      lockedUntil: null,
    },
  });
}

export async function markJobDeadLetter(jobId: string, reason: string): Promise<void> {
  await prisma.$transaction([
    prisma.job.update({
      where: { id: jobId },
      data: { status: "DEAD_LETTER", lastError: reason, claimToken: null, lockedUntil: null },
    }),
    prisma.deadLetterEntry.create({ data: { jobId, reason } }),
  ]);
}

/**
 * Reclaims jobs whose visibility timeout has expired - the worker that
 * claimed them presumably crashed or was killed mid-execution. No FOR
 * UPDATE SKIP LOCKED needed: this is a plain conditional UPDATE (not a
 * "pick one candidate" selection), so ordinary read-committed semantics
 * already make it safe for multiple workers' reclaim sweeps to run
 * concurrently without double-processing.
 */
export async function reclaimExpiredClaims(): Promise<number> {
  const result = await prisma.job.updateMany({
    where: { status: { in: ["CLAIMED", "RUNNING"] }, lockedUntil: { lt: new Date() } },
    data: {
      status: "QUEUED",
      claimToken: null,
      claimedByWorkerId: null,
      claimedAt: null,
      lockedUntil: null,
      lastError: "Reclaimed after visibility timeout expired (worker likely crashed)",
    },
  });
  return result.count;
}

/**
 * Records one execution attempt's outcome. Called once per attempt
 * (success, failure, or timeout) by the worker's claim loop -
 * PROJECT_OVERVIEW.md's "Execution Logs: a durable, timestamped record
 * of everything that happened during a job's execution — attempts,
 * errors, durations — for debugging and audit purposes."
 */
export async function recordExecutionLog(entry: {
  jobId: string;
  workerId: string;
  attemptNumber: number;
  outcome: "SUCCESS" | "FAILURE" | "TIMEOUT";
  errorMessage?: string;
  errorStack?: string;
  startedAt: Date;
  finishedAt: Date;
}): Promise<void> {
  await prisma.executionLog.create({
    data: {
      jobId: entry.jobId,
      workerId: entry.workerId,
      attemptNumber: entry.attemptNumber,
      outcome: entry.outcome,
      errorMessage: entry.errorMessage,
      errorStack: entry.errorStack,
      startedAt: entry.startedAt,
      finishedAt: entry.finishedAt,
      durationMs: entry.finishedAt.getTime() - entry.startedAt.getTime(),
    },
  });
}

/** Fetches a job's full execution history, most recent attempt first. */
export async function getExecutionLogsForJob(jobId: string): Promise<
  Array<{
    id: string;
    attemptNumber: number;
    outcome: string;
    errorMessage: string | null;
    startedAt: Date;
    finishedAt: Date;
    durationMs: number;
    workerId: string | null;
  }>
> {
  return prisma.executionLog.findMany({
    where: { jobId },
    orderBy: { attemptNumber: "desc" },
  });
}

/** Fetches a worker's queue bindings (overview: workers "can specialize in specific queues"). */
export async function getWorkerQueueIds(workerId: string): Promise<string[]> {
  const bindings = await prisma.workerQueueBinding.findMany({
    where: { workerId },
    select: { queueId: true },
  });
  return bindings.map((b) => b.queueId);
}
