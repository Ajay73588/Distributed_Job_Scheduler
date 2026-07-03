import { describe, expect, it } from "vitest";
import { applyJitter, computeBackoffDelayMs } from "../retry/backoff.js";

describe("computeBackoffDelayMs", () => {
  it("returns a constant delay for FIXED strategy", () => {
    const params = { strategy: "FIXED" as const, baseDelayMs: 1000, maxDelayMs: 60_000 };
    expect(computeBackoffDelayMs({ ...params, attemptNumber: 1 })).toBe(1000);
    expect(computeBackoffDelayMs({ ...params, attemptNumber: 5 })).toBe(1000);
  });

  it("grows linearly with attempt number for LINEAR strategy", () => {
    const params = { strategy: "LINEAR" as const, baseDelayMs: 1000, maxDelayMs: 60_000 };
    expect(computeBackoffDelayMs({ ...params, attemptNumber: 1 })).toBe(1000);
    expect(computeBackoffDelayMs({ ...params, attemptNumber: 3 })).toBe(3000);
  });

  it("doubles each attempt for EXPONENTIAL strategy", () => {
    const params = { strategy: "EXPONENTIAL" as const, baseDelayMs: 1000, maxDelayMs: 1_000_000 };
    expect(computeBackoffDelayMs({ ...params, attemptNumber: 1 })).toBe(1000);
    expect(computeBackoffDelayMs({ ...params, attemptNumber: 2 })).toBe(2000);
    expect(computeBackoffDelayMs({ ...params, attemptNumber: 3 })).toBe(4000);
    expect(computeBackoffDelayMs({ ...params, attemptNumber: 5 })).toBe(16_000);
  });

  it("never exceeds maxDelayMs, regardless of strategy", () => {
    const result = computeBackoffDelayMs({
      strategy: "EXPONENTIAL",
      attemptNumber: 20,
      baseDelayMs: 1000,
      maxDelayMs: 30_000,
    });
    expect(result).toBe(30_000);
  });

  it("throws for a non-positive attemptNumber", () => {
    expect(() =>
      computeBackoffDelayMs({
        strategy: "FIXED",
        attemptNumber: 0,
        baseDelayMs: 1000,
        maxDelayMs: 60_000,
      }),
    ).toThrow(RangeError);
  });
});

describe("applyJitter", () => {
  it("returns a value in [0, delayMs)", () => {
    const jittered = applyJitter(1000, () => 0.999999);
    expect(jittered).toBeGreaterThanOrEqual(0);
    expect(jittered).toBeLessThan(1000);
  });

  it("returns 0 when the random source returns 0", () => {
    expect(applyJitter(5000, () => 0)).toBe(0);
  });
});
