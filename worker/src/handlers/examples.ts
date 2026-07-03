import { FatalJobError, TransientError } from "@job-scheduler/shared";
import { z } from "zod";
import { logger } from "../lib/logger.js";
import { registerJobHandler } from "./registry.js";

const sendEmailPayloadSchema = z.object({
  to: z.string().email(),
  subject: z.string().min(1),
  body: z.string(),
});

/**
 * Demonstrates one of the overview's real-world examples ("Email sending
 * ... retries must happen without blocking the user"). This is a
 * simulated send (no real mail provider wired up) - the point is
 * demonstrating the handler contract: validate the payload, do the work,
 * throw a classified error on failure.
 */
async function sendEmailHandler(payload: unknown): Promise<void> {
  const parsed = sendEmailPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    // A malformed payload can never succeed no matter how many times it's
    // retried - FatalJobError sends it straight to the Dead Letter Queue
    // rather than burning through attempts pointlessly.
    throw new FatalJobError("Invalid send_email payload", { issues: parsed.error.issues });
  }

  logger.info({ to: parsed.data.to, subject: parsed.data.subject }, "Simulating email send");

  // Simulated transient failure to exercise the retry path in demos/tests:
  // a real handler would call an actual mail provider's API here.
  if (parsed.data.to.endsWith("@simulate-failure.test")) {
    throw new TransientError("Simulated mail provider timeout");
  }
}

/** Trivial handler used for smoke-testing the pipeline end-to-end. */
async function noopHandler(): Promise<void> {
  // Intentionally does nothing.
}

export function registerExampleHandlers(): void {
  registerJobHandler("send_email", sendEmailHandler);
  registerJobHandler("noop", noopHandler);
}
