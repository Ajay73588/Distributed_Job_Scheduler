/**
 * These string-literal unions intentionally MIRROR the enums defined in
 * database/prisma/schema.prisma (JobStatus, Role, BackoffStrategy, etc).
 *
 * WHY DUPLICATE THEM instead of importing Prisma's generated enums?
 * `frontend` must never depend on `@job-scheduler/database` — the dashboard
 * talks to the system exclusively through the REST API, never touches
 * Postgres directly, and should not need a DB connection string or Prisma's
 * generated client just to type-check a status badge. `shared` is the one
 * package all three apps (frontend, backend, worker) may depend on; it must
 * therefore hold its OWN copy of the contract, not re-export Prisma's.
 *
 * `backend` is responsible for keeping these two definitions in sync — see
 * the exhaustiveness check in backend's Prisma<->DTO mapping layer
 * (added in the Jobs milestone), which fails to compile if they diverge.
 */

export const JOB_STATUSES = [
  "SCHEDULED",
  "QUEUED",
  "CLAIMED",
  "RUNNING",
  "COMPLETED",
  "FAILED",
  "RETRYING",
  "DEAD_LETTER",
  "CANCELLED",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Terminal statuses a job can never transition out of. */
export const TERMINAL_JOB_STATUSES: readonly JobStatus[] = [
  "COMPLETED",
  "DEAD_LETTER",
  "CANCELLED",
];

export const BACKOFF_STRATEGIES = ["FIXED", "LINEAR", "EXPONENTIAL"] as const;
export type BackoffStrategy = (typeof BACKOFF_STRATEGIES)[number];

export const WORKER_STATUSES = ["IDLE", "BUSY", "DRAINING", "OFFLINE"] as const;
export type WorkerStatus = (typeof WORKER_STATUSES)[number];

export const QUEUE_STATES = ["ACTIVE", "PAUSED"] as const;
export type QueueState = (typeof QUEUE_STATES)[number];

export const EXECUTION_OUTCOMES = ["SUCCESS", "FAILURE", "TIMEOUT"] as const;
export type ExecutionOutcome = (typeof EXECUTION_OUTCOMES)[number];

export const ROLES = ["VIEWER", "OPERATOR", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

/** Ordering used for permission checks: index comparison, not string compare. */
export const ROLE_RANK: Record<Role, number> = {
  VIEWER: 0,
  OPERATOR: 1,
  ADMIN: 2,
};

export function roleAtLeast(actual: Role, required: Role): boolean {
  return ROLE_RANK[actual] >= ROLE_RANK[required];
}
