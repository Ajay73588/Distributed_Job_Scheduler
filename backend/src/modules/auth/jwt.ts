import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { getEnv } from "../../config/env.js";

export interface AccessTokenPayload {
  sub: string; // userId
  email: string;
}

/**
 * Access tokens deliberately carry ONLY identity (userId, email) — never
 * role or organizationId. Embedding role in the token is a classic JWT
 * pitfall: if an admin's role is downgraded, every token they already hold
 * keeps working with the OLD role until it expires. Instead, the
 * authorization middleware looks up `Membership` fresh from the database
 * on every request scoped to an organization. The cost is one extra
 * indexed query per authorized request; the benefit is that permission
 * changes take effect immediately, which matters far more for an admin
 * tool that manages production job queues.
 */
export function signAccessToken(payload: AccessTokenPayload): string {
  const { JWT_ACCESS_SECRET, JWT_ACCESS_EXPIRES_IN } = getEnv();
  // Cast is safe: JWT_ACCESS_EXPIRES_IN is validated at startup (env.ts)
  // against the exact pattern jsonwebtoken's StringValue type expects.
  return jwt.sign(payload, JWT_ACCESS_SECRET, {
    expiresIn: JWT_ACCESS_EXPIRES_IN as NonNullable<jwt.SignOptions["expiresIn"]>,
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const { JWT_ACCESS_SECRET } = getEnv();
  // jwt.verify throws (TokenExpiredError / JsonWebTokenError) on any
  // failure - the caller (authenticate middleware) is responsible for
  // catching and translating to an UnauthorizedError.
  return jwt.verify(token, JWT_ACCESS_SECRET) as AccessTokenPayload;
}

export interface IssuedRefreshToken {
  /** The raw token returned to the client - shown exactly once, never stored raw. */
  token: string;
  /** SHA-256 hash of `token` - what actually gets persisted in RefreshToken.tokenHash. */
  tokenHash: string;
  expiresAt: Date;
}

/**
 * Refresh tokens are opaque random bytes, NOT JWTs. Unlike access tokens,
 * they must be revocable before their natural expiry (logout, compromise
 * response) - a signed JWT can't be un-issued without a server-side denylist,
 * which just reinvents a DB-backed token table anyway. So we cut out the
 * middleman: generate high-entropy randomness, hash it for storage
 * (RefreshToken.tokenHash), and only the hash ever touches the database.
 * A leaked database dump can't be used to reconstruct valid refresh tokens.
 */
export function issueRefreshToken(): IssuedRefreshToken {
  const { JWT_REFRESH_EXPIRES_IN } = getEnv();
  const token = randomBytes(48).toString("base64url");
  const tokenHash = hashRefreshToken(token);
  const expiresAt = new Date(Date.now() + parseDurationMs(JWT_REFRESH_EXPIRES_IN));
  return { token, tokenHash, expiresAt };
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Parses simple duration strings like "30d", "15m", "12h", "45s" into milliseconds. */
export function parseDurationMs(duration: string): number {
  const match = /^(\d+)(ms|s|m|h|d)$/.exec(duration.trim());
  if (!match) {
    throw new Error(`Invalid duration string: "${duration}" (expected e.g. "30d", "15m", "12h")`);
  }
  const [, valueStr, unit] = match as unknown as [string, string, "ms" | "s" | "m" | "h" | "d"];
  const value = Number(valueStr);

  const unitMs: Record<"ms" | "s" | "m" | "h" | "d", number> = {
    ms: 1,
    s: 1000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  };
  return value * unitMs[unit];
}
