import { prisma } from "../client.js";

/**
 * Promotes SCHEDULED jobs whose scheduledAt has arrived to QUEUED, making
 * them eligible for claimNextJob (which only ever looks at status='QUEUED').
 * A plain conditional UPDATE - safe to run from multiple backend
 * instances concurrently without double-processing, same reasoning as
 * job-execution.ts's reclaimExpiredClaims.
 */
export async function promoteScheduledJobsToQueued(): Promise<number> {
  const result = await prisma.job.updateMany({
    where: { status: "SCHEDULED", scheduledAt: { lte: new Date() } },
    data: { status: "QUEUED" },
  });
  return result.count;
}

export interface DueRecurringSchedule {
  id: string;
  name: string;
  cronExpression: string;
  jobType: string;
  payloadTemplate: unknown;
  priority: number;
  timezone: string;
  queueId: string;
  organizationId: string;
  projectId: string;
}

/** Finds enabled recurring schedules whose nextRunAt has arrived. */
export async function findDueRecurringSchedules(): Promise<DueRecurringSchedule[]> {
  return prisma.recurringJobSchedule.findMany({
    where: { enabled: true, nextRunAt: { lte: new Date() } },
  });
}

/**
 * Records that a recurring schedule fired, advancing it to its next
 * occurrence. Called once per materialized Job instance - see
 * backend/src/scheduler for the cron-expression math (kept out of the
 * database package, which stays free of cron-parsing logic as a
 * dependency; that's an application-layer concern).
 */
export async function recordRecurringRun(scheduleId: string, nextRunAt: Date): Promise<void> {
  await prisma.recurringJobSchedule.update({
    where: { id: scheduleId },
    data: { lastRunAt: new Date(), nextRunAt },
  });
}
