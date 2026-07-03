import { markStaleWorkersOffline, reclaimExpiredClaims } from "@job-scheduler/database";
import { logger } from "../lib/logger.js";

/**
 * Two independent sweeps on one timer:
 *   1. reclaimExpiredClaims: jobs whose visibility timeout passed - the
 *      worker that claimed them likely crashed mid-execution.
 *   2. markStaleWorkersOffline: worker rows whose heartbeat went silent.
 *
 * Every worker instance runs this sweep - it's a plain conditional UPDATE
 * (see database/src/job-execution/job-execution.ts), safe to run
 * concurrently from many processes without double-processing.
 */
export function startReclaimSweep(intervalMs: number, staleWorkerThresholdMs: number): () => void {
  const timer = setInterval(() => {
    void (async () => {
      try {
        const reclaimedJobs = await reclaimExpiredClaims();
        if (reclaimedJobs > 0) {
          logger.warn({ reclaimedJobs }, "Reclaimed jobs with expired visibility timeouts");
        }

        const offlinedWorkers = await markStaleWorkersOffline(staleWorkerThresholdMs);
        if (offlinedWorkers > 0) {
          logger.warn({ offlinedWorkers }, "Marked stale workers OFFLINE (no recent heartbeat)");
        }
      } catch (err) {
        logger.error({ err }, "Reclaim sweep failed");
      }
    })();
  }, intervalMs);

  return () => clearInterval(timer);
}
