/**
 * Base class for all application errors. Two consumers care about the
 * shape of this hierarchy:
 *
 *   - backend: maps `httpStatus` to the actual HTTP response, so route
 *     handlers throw domain errors and a single error-handling middleware
 *     (added in the Authentication milestone) does the translation —
 *     no route handler hand-writes `res.status(404).json(...)` itself.
 *
 *   - worker: reads `retryable` to decide whether a job's failure should
 *     go through the Retry Manager or fail permanently on the first
 *     attempt (overview: "Error Handling: Failures must be caught,
 *     classified (retryable vs. fatal), and handled predictably").
 */
export abstract class AppError extends Error {
  abstract readonly httpStatus: number;
  abstract readonly retryable: boolean;
  abstract readonly code: string;

  constructor(
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace?.(this, this.constructor);
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      details: this.details,
    };
  }
}

/** Malformed input — the caller's fault. Never retryable. */
export class ValidationError extends AppError {
  readonly httpStatus = 400;
  readonly retryable = false;
  readonly code = "VALIDATION_ERROR";
}

/** Missing/invalid credentials. Never retryable. */
export class UnauthorizedError extends AppError {
  readonly httpStatus = 401;
  readonly retryable = false;
  readonly code = "UNAUTHORIZED";
}

/** Authenticated, but lacks the required Role for this action. Never retryable. */
export class ForbiddenError extends AppError {
  readonly httpStatus = 403;
  readonly retryable = false;
  readonly code = "FORBIDDEN";
}

/** The requested entity doesn't exist (or isn't visible to this tenant). Never retryable. */
export class NotFoundError extends AppError {
  readonly httpStatus = 404;
  readonly retryable = false;
  readonly code = "NOT_FOUND";

  constructor(entity: string, id: string) {
    super(`${entity} not found: ${id}`, { entity, id });
  }
}

/** State conflict — e.g. claiming an already-claimed job, duplicate idempotency key. Never retryable by the CALLER; the worker may still retry the underlying job depending on context. */
export class ConflictError extends AppError {
  readonly httpStatus = 409;
  readonly retryable = false;
  readonly code = "CONFLICT";
}

/** Caller exceeded their request-rate allowance. Retryable after backing off. */
export class RateLimitError extends AppError {
  readonly httpStatus = 429;
  readonly retryable = true;
  readonly code = "RATE_LIMITED";
}

/**
 * A downstream dependency (DB, third-party API, network) failed in a way
 * that will plausibly succeed on retry. This is the DEFAULT classification
 * for unexpected errors raised inside job execution — see worker's
 * Retry Manager.
 */
export class TransientError extends AppError {
  readonly httpStatus = 503;
  readonly retryable = true;
  readonly code = "TRANSIENT_ERROR";
}

/** A job handler explicitly determined its failure can never succeed on retry (e.g. malformed permanent job payload). */
export class FatalJobError extends AppError {
  readonly httpStatus = 422;
  readonly retryable = false;
  readonly code = "FATAL_JOB_ERROR";
}

/**
 * Normalizes an unknown thrown value (which, in JS, can legally be
 * anything — not just an Error) into an AppError, defaulting to
 * TransientError so unexpected failures are retried rather than
 * permanently failing a job on a fluke.
 */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof Error) return new TransientError(err.message, { originalName: err.name });
  return new TransientError("Unknown error", { originalValue: String(err) });
}
