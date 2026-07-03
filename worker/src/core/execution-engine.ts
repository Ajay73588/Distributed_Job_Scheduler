import { FatalJobError } from "@job-scheduler/shared";
import { getJobHandler } from "../handlers/registry.js";

export interface ExecutableJob {
  type: string;
  payload: unknown;
}

/**
 * Runs the registered handler for `job.type`. A missing handler is a
 * FatalJobError (not TransientError) - retrying against a handler that
 * doesn't exist can never succeed, so it goes straight to the Dead
 * Letter Queue instead of burning through attempts.
 */
export async function executeJob(job: ExecutableJob): Promise<void> {
  const handler = getJobHandler(job.type);
  if (!handler) {
    throw new FatalJobError(`No handler registered for job type "${job.type}"`);
  }
  await handler(job.payload);
}
