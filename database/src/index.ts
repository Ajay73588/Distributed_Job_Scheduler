/**
 * @job-scheduler/database
 *
 * Exports a single, shared PrismaClient instance, all generated types,
 * and the worker-facing job-execution and worker-registry operations
 * (claim, retry, DLQ, reclaim, heartbeats). backend and worker MUST
 * import from here rather than instantiating their own PrismaClient -
 * one client per process, reused across requests/polls, is the standard
 * production pattern (connection pooling is handled internally by
 * Prisma's engine; creating a new client per call would exhaust the
 * Postgres connection limit under load).
 */
export * from "./client.js";
export * from "./job-execution/job-execution.js";
export * from "./worker-registry/worker-registry.js";
export * from "./scheduler/scheduler-data.js";
export * from "./metrics/metrics-data.js";
