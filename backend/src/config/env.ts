import { baseEnvSchema, loadEnv } from "@job-scheduler/shared";
import { z } from "zod";

/**
 * Backend extends the common env schema with its own required vars.
 * Kept in its own file (not inlined in index.ts) so it can be imported by
 * tests without booting the actual HTTP server.
 */
export const backendEnvSchema = baseEnvSchema.extend({
  PORT: z.coerce.number().int().positive().default(4000),

  // Access tokens are short-lived and stateless (verified without a DB
  // hit on every request) - the secret must be long enough to resist
  // brute force; 32 chars is a practical minimum for HS256.
  JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
  JWT_ACCESS_EXPIRES_IN: z
    .string()
    .regex(/^\d+(ms|s|m|h|d)$/, 'Must look like "15m", "12h", "30d", etc.')
    .default("15m"),

  // Refresh tokens are opaque + DB-backed (see auth module), but we still
  // sign a lightweight envelope so token *format* is uniform; the real
  // revocation authority is the `revokedAt` column, not this secret.
  JWT_REFRESH_SECRET: z.string().min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
  JWT_REFRESH_EXPIRES_IN: z
    .string()
    .regex(/^\d+(ms|s|m|h|d)$/, 'Must look like "15m", "12h", "30d", etc.')
    .default("30d"),

  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),

  CORS_ORIGIN: z.string().default("http://localhost:3000"),

  /** How often the Scheduler sweeps for SCHEDULED jobs and due recurring schedules. */
  SCHEDULER_INTERVAL_MS: z.coerce.number().int().min(1000).default(5000),
});

export type BackendEnv = z.infer<typeof backendEnvSchema>;

let cachedEnv: BackendEnv | undefined;

/** Lazily loads and caches validated env - called once at startup, reused everywhere. */
export function getEnv(): BackendEnv {
  if (!cachedEnv) {
    cachedEnv = loadEnv(backendEnvSchema);
  }
  return cachedEnv;
}
