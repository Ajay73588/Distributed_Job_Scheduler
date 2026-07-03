import { baseEnvSchema, loadEnv } from "@job-scheduler/shared";
import { z } from "zod";

export const workerEnvSchema = baseEnvSchema.extend({
  /** Comma-separated list of Queue UUIDs this worker instance polls. Empty = polls nothing (fails fast at startup instead of silently idling forever). */
  WORKER_QUEUE_IDS: z
    .string()
    .min(1, "WORKER_QUEUE_IDS must list at least one queue UUID, comma-separated")
    .transform((value) => value.split(",").map((id) => id.trim())),

  /** Max jobs this process executes concurrently. */
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(5),

  /** How often to poll for new work when idle. */
  WORKER_POLL_INTERVAL_MS: z.coerce.number().int().min(100).default(1000),

  /** How often to update this worker's heartbeat row. */
  WORKER_HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(1000).default(10_000),

  /** How long a claimed job may run before another worker's reclaim sweep considers it abandoned. */
  WORKER_CLAIM_VISIBILITY_TIMEOUT_MS: z.coerce.number().int().min(5000).default(60_000),

  /** How often to sweep for expired claims (crashed workers' abandoned jobs). */
  WORKER_RECLAIM_INTERVAL_MS: z.coerce.number().int().min(1000).default(15_000),

  /** How long without a heartbeat before a Worker row is marked OFFLINE. */
  WORKER_STALE_THRESHOLD_MS: z.coerce.number().int().min(5000).default(45_000),

  /** Grace period for in-flight jobs to finish during graceful shutdown before force-exit. */
  WORKER_SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30_000),
});

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

let cachedEnv: WorkerEnv | undefined;

export function getEnv(): WorkerEnv {
  if (!cachedEnv) {
    cachedEnv = loadEnv(workerEnvSchema);
  }
  return cachedEnv;
}
