import {
  findDueRecurringSchedules,
  promoteScheduledJobsToQueued,
  recordRecurringRun,
} from "@job-scheduler/database";
import { logger } from "../lib/logger.js";
import { PrismaJobRepository } from "../modules/jobs/jobs.repository.prisma.js";
import { DEFAULT_RETRY_POLICY } from "../modules/jobs/jobs.types.js";
import { computeNextRunAt } from "./cron.js";

const jobRepository = new PrismaJobRepository();

/**
 * The Scheduler: time-based logic living in backend per
 * PROJECT_OVERVIEW.md's folder structure ("backend/... scheduling logic
 * that forms the system's application layer"). Two responsibilities on
 * one timer:
 *
 *   1. Promote SCHEDULED jobs whose time arrived to QUEUED.
 *   2. Materialize new Job instances from due RecurringJobSchedule rows,
 *      then advance each schedule to its next occurrence.
 *
 * Automated job creation here does NOT write an AuditLog entry - audit
 * logs are for "who did this" accountability on administrative actions
 * (overview's Security Considerations); a cron firing isn't a user
 * action. It's still fully observable via structured logging below and
 * via the created Job's own row/ExecutionLog history.
 */
export function startScheduler(intervalMs: number): () => void {
  const timer = setInterval(() => {
    void runSchedulerTick().catch((err: unknown) => {
      logger.error({ err }, "Scheduler tick failed");
    });
  }, intervalMs);

  return () => clearInterval(timer);
}

export async function runSchedulerTick(): Promise<void> {
  const promoted = await promoteScheduledJobsToQueued();
  if (promoted > 0) {
    logger.info({ promoted }, "Promoted SCHEDULED jobs to QUEUED");
  }

  const dueSchedules = await findDueRecurringSchedules();
  for (const schedule of dueSchedules) {
    try {
      await jobRepository.create(
        schedule.organizationId,
        schedule.projectId,
        schedule.queueId,
        { type: schedule.jobType, payload: schedule.payloadTemplate, priority: schedule.priority },
        DEFAULT_RETRY_POLICY,
      );

      const nextRunAt = computeNextRunAt(schedule.cronExpression, schedule.timezone);
      await recordRecurringRun(schedule.id, nextRunAt);

      logger.info(
        { scheduleId: schedule.id, scheduleName: schedule.name, nextRunAt },
        "Materialized job instance from recurring schedule",
      );
    } catch (err) {
      // One broken schedule (e.g. a cron expression that somehow became
      // invalid) must not stop every other schedule in this tick from
      // running - isolate the failure per-schedule.
      logger.error({ err, scheduleId: schedule.id }, "Failed to materialize recurring job instance");
    }
  }
}
