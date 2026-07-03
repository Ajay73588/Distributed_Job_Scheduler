/**
 * A job handler executes ONE job's logic given its payload. Handlers
 * throw to signal failure - shared's AppError subclasses (TransientError,
 * FatalJobError, etc.) let a handler explicitly control retry
 * classification; any other thrown value is treated as a retryable
 * TransientError by default (see shared's toAppError).
 */
export type JobHandler = (payload: unknown) => Promise<void>;

const handlers = new Map<string, JobHandler>();

/**
 * Registers a handler for a job `type` string. This is the ENTIRE
 * extension point for adding new job types to the system (overview:
 * "New job types... can be added without redesigning the core system") -
 * no changes to the claim loop, retry manager, or database schema are
 * ever required to add one.
 */
export function registerJobHandler(type: string, handler: JobHandler): void {
  if (handlers.has(type)) {
    throw new Error(`A handler for job type "${type}" is already registered`);
  }
  handlers.set(type, handler);
}

export function getJobHandler(type: string): JobHandler | undefined {
  return handlers.get(type);
}

/** Test-only: clears all registered handlers between test cases. */
export function clearJobHandlers(): void {
  handlers.clear();
}
