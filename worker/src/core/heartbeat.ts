import { sendHeartbeat } from "@job-scheduler/database";
import { logger } from "../lib/logger.js";

export type WorkerHeartbeatStatus = "IDLE" | "BUSY" | "DRAINING";

/**
 * Sends a periodic "I'm alive" signal (overview: "Worker Heartbeats").
 * Combined with the reclaim sweep's `lockedUntil` check, this is the
 * system's two-layer defense against crashed workers: heartbeats detect
 * the PROCESS is gone; `lockedUntil` detects an individual CLAIM is stale
 * even before the heartbeat sweep runs.
 */
export function startHeartbeat(
  workerId: string,
  intervalMs: number,
  getStatus: () => WorkerHeartbeatStatus,
): () => void {
  const timer = setInterval(() => {
    void sendHeartbeat(workerId, getStatus()).catch((err: unknown) => {
      logger.error({ err }, "Failed to send heartbeat");
    });
  }, intervalMs);

  return () => clearInterval(timer);
}
