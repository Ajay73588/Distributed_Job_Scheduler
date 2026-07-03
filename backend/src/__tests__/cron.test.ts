import { ValidationError } from "@job-scheduler/shared";
import { describe, expect, it } from "vitest";
import { computeNextRunAt } from "../scheduler/cron.js";

describe("computeNextRunAt", () => {
  it("computes the next occurrence for a simple daily cron expression", () => {
    const from = new Date("2026-01-01T00:00:00.000Z"); // a Thursday
    const next = computeNextRunAt("0 2 * * *", "UTC", from); // every day at 02:00 UTC
    expect(next.toISOString()).toBe("2026-01-01T02:00:00.000Z");
  });

  it("rolls over to the next day when the time has already passed today", () => {
    const from = new Date("2026-01-01T03:00:00.000Z");
    const next = computeNextRunAt("0 2 * * *", "UTC", from);
    expect(next.toISOString()).toBe("2026-01-02T02:00:00.000Z");
  });

  it("respects a non-UTC timezone", () => {
    const from = new Date("2026-01-01T00:00:00.000Z");
    // 09:00 in America/New_York (UTC-5 in January) is 14:00 UTC.
    const next = computeNextRunAt("0 9 * * *", "America/New_York", from);
    expect(next.toISOString()).toBe("2026-01-01T14:00:00.000Z");
  });

  it("throws a ValidationError for a malformed cron expression", () => {
    expect(() => computeNextRunAt("not a cron expression", "UTC")).toThrow(ValidationError);
  });

  it("throws a ValidationError (not a raw library error) so callers get a consistent error type", () => {
    try {
      computeNextRunAt("* * * * * * * *", "UTC");
      expect.fail("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationError);
    }
  });
});
