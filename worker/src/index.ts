/**
 * Worker process entry point.
 *
 * Responsible for: registering this process as a Worker, binding it to
 * its configured queues, starting the claim loop / heartbeat / reclaim
 * sweep, and handling graceful shutdown so a deploy or restart never
 * silently abandons an in-flight job.
 */
import { hostname as osHostname } from "node:os";
import {
  bindWorkerToQueues,
  disconnectDatabase,
  markWorkerOffline,
  registerWorker,
} from "@job-scheduler/database";
import { getEnv } from "./config/env.js";
import { ClaimLoop } from "./core/claim-loop.js";
import { startHeartbeat, type WorkerHeartbeatStatus } from "./core/heartbeat.js";
import { startReclaimSweep } from "./core/reclaim-sweep.js";
import { registerExampleHandlers } from "./handlers/examples.js";
import { logger } from "./lib/logger.js";

async function main(): Promise<void> {
  const env = getEnv();

  // In production, one process per container - processId distinguishes
  // multiple worker processes on the same host during local development.
  const hostname = osHostname();
  const processId = String(process.pid);

  registerExampleHandlers();

  const worker = await registerWorker(hostname, processId, env.WORKER_CONCURRENCY);
  await bindWorkerToQueues(worker.id, env.WORKER_QUEUE_IDS);

  logger.info(
    { workerId: worker.id, hostname, processId, queues: env.WORKER_QUEUE_IDS, concurrency: env.WORKER_CONCURRENCY },
    "Worker registered and starting",
  );

  const claimLoop = new ClaimLoop({
    queueIds: env.WORKER_QUEUE_IDS,
    workerId: worker.id,
    concurrency: env.WORKER_CONCURRENCY,
    pollIntervalMs: env.WORKER_POLL_INTERVAL_MS,
    visibilityTimeoutMs: env.WORKER_CLAIM_VISIBILITY_TIMEOUT_MS,
  });
  claimLoop.start();

  const getHeartbeatStatus = (): WorkerHeartbeatStatus =>
    claimLoop.getActiveCount() > 0 ? "BUSY" : "IDLE";
  const stopHeartbeat = startHeartbeat(worker.id, env.WORKER_HEARTBEAT_INTERVAL_MS, getHeartbeatStatus);
  const stopReclaimSweep = startReclaimSweep(env.WORKER_RECLAIM_INTERVAL_MS, env.WORKER_STALE_THRESHOLD_MS);

  let shuttingDown = false;

  async function shutdown(signal: string): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;

    logger.info({ signal }, "Shutdown signal received - draining in-flight jobs");
    stopHeartbeat();
    stopReclaimSweep();

    const { finishedCleanly, stillRunning } = await claimLoop.drain(env.WORKER_SHUTDOWN_TIMEOUT_MS);
    if (!finishedCleanly) {
      logger.warn(
        { stillRunning },
        "Shutdown timeout reached with jobs still running - they remain CLAIMED and will be " +
          "reclaimed by another worker's sweep once their visibility timeout expires",
      );
    } else {
      logger.info("All in-flight jobs finished cleanly");
    }

    await markWorkerOffline(worker.id);
    await disconnectDatabase();
    logger.info("Worker shutdown complete");
    process.exit(0);
  }

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((err: unknown) => {
  logger.error({ err }, "Worker failed to start");
  process.exit(1);
});
