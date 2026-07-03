import { describe, expect, it } from "vitest";
import {
  ConflictError,
  NotFoundError,
  TransientError,
  ValidationError,
  toAppError,
} from "../errors/app-error.js";

describe("AppError subclasses", () => {
  it("NotFoundError formats a helpful message and exposes entity/id in details", () => {
    const err = new NotFoundError("Job", "abc-123");
    expect(err.message).toBe("Job not found: abc-123");
    expect(err.httpStatus).toBe(404);
    expect(err.retryable).toBe(false);
    expect(err.details).toEqual({ entity: "Job", id: "abc-123" });
  });

  it("ValidationError and ConflictError are never retryable", () => {
    expect(new ValidationError("bad input").retryable).toBe(false);
    expect(new ConflictError("already claimed").retryable).toBe(false);
  });

  it("TransientError is retryable", () => {
    expect(new TransientError("db timeout").retryable).toBe(true);
  });

  it("toJSON omits the stack trace and exposes code/message/details", () => {
    const err = new NotFoundError("Queue", "q1");
    const json = err.toJSON();
    expect(json).toEqual({
      code: "NOT_FOUND",
      message: "Queue not found: q1",
      details: { entity: "Queue", id: "q1" },
    });
  });
});

describe("toAppError", () => {
  it("passes an existing AppError through unchanged", () => {
    const original = new ValidationError("nope");
    expect(toAppError(original)).toBe(original);
  });

  it("wraps a plain Error as a retryable TransientError", () => {
    const wrapped = toAppError(new Error("ECONNRESET"));
    expect(wrapped).toBeInstanceOf(TransientError);
    expect(wrapped.retryable).toBe(true);
    expect(wrapped.message).toBe("ECONNRESET");
  });

  it("wraps a thrown non-Error value safely", () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- testing malformed throw
    const wrapped = toAppError("string thrown from somewhere");
    expect(wrapped).toBeInstanceOf(TransientError);
    expect(wrapped.retryable).toBe(true);
  });
});
