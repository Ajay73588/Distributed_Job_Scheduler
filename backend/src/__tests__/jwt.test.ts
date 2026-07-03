import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import {
  hashRefreshToken,
  issueRefreshToken,
  parseDurationMs,
  signAccessToken,
  verifyAccessToken,
} from "../modules/auth/jwt.js";

describe("access tokens", () => {
  it("round-trips a signed payload", () => {
    const token = signAccessToken({ sub: "user-1", email: "a@example.com" });
    const decoded = verifyAccessToken(token);
    expect(decoded.sub).toBe("user-1");
    expect(decoded.email).toBe("a@example.com");
  });

  it("rejects a token signed with a different secret", () => {
    const forged = jwt.sign({ sub: "attacker", email: "x@x.com" }, "wrong-secret-that-is-long-enough");
    expect(() => verifyAccessToken(forged)).toThrow();
  });

  it("rejects a malformed token", () => {
    expect(() => verifyAccessToken("not-a-real-token")).toThrow();
  });
});

describe("refresh tokens", () => {
  it("issues a high-entropy token distinct from its stored hash", () => {
    const issued = issueRefreshToken();
    expect(issued.token).not.toBe(issued.tokenHash);
    expect(issued.token.length).toBeGreaterThan(32);
    expect(issued.tokenHash).toMatch(/^[a-f0-9]{64}$/); // sha256 hex
  });

  it("produces a future expiry date", () => {
    const issued = issueRefreshToken();
    expect(issued.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("hashRefreshToken is deterministic - same input, same hash", () => {
    expect(hashRefreshToken("abc")).toBe(hashRefreshToken("abc"));
    expect(hashRefreshToken("abc")).not.toBe(hashRefreshToken("abd"));
  });

  it("two issued tokens never collide", () => {
    const a = issueRefreshToken();
    const b = issueRefreshToken();
    expect(a.token).not.toBe(b.token);
  });
});

describe("parseDurationMs", () => {
  it.each([
    ["30d", 30 * 86_400_000],
    ["15m", 15 * 60_000],
    ["12h", 12 * 3_600_000],
    ["45s", 45 * 1000],
    ["500ms", 500],
  ])("parses %s correctly", (input, expected) => {
    expect(parseDurationMs(input)).toBe(expected);
  });

  it("throws on an invalid format", () => {
    expect(() => parseDurationMs("thirty days")).toThrow();
    expect(() => parseDurationMs("30")).toThrow();
    expect(() => parseDurationMs("d30")).toThrow();
  });
});
