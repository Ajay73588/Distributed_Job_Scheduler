import { z } from "zod";

/**
 * Environment variables common to EVERY Node process in this system
 * (backend and worker both need these; frontend gets its own
 * NEXT_PUBLIC_-prefixed schema since it runs in the browser too).
 *
 * Each service extends this with its own schema via `.extend()`
 * (see backend/src/config/env.ts and worker/src/config/env.ts) rather
 * than duplicating these fields — DRY, and it guarantees both processes
 * agree on what "a valid DATABASE_URL" or "a valid LOG_LEVEL" means.
 *
 * WHY VALIDATE ENV AT ALL: a missing or malformed environment variable
 * should crash the process at startup with a clear, actionable error —
 * not surface three hours later as a cryptic runtime failure deep inside
 * a job execution. This is a deliberate fail-fast boundary.
 */
export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z
    .string()
    .url()
    .refine((url) => url.startsWith("postgresql://") || url.startsWith("postgres://"), {
      message: "DATABASE_URL must be a postgresql:// connection string",
    }),
  LOG_LEVEL: z
    .enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"])
    .default("info"),
});

export type BaseEnv = z.infer<typeof baseEnvSchema>;

/**
 * Validates `source` (defaults to process.env) against `schema`, and exits
 * the process with a readable error listing every violation if it fails.
 * Intentionally synchronous and called once at process startup — never
 * lazily, so config errors are never deferred to first-request time.
 */
export function loadEnv<T extends z.ZodTypeAny>(
  schema: T,
  source: Record<string, string | undefined> = process.env,
  onInvalid: (message: string) => never = (message) => {
    // eslint-disable-next-line no-console -- this runs before the logger exists
    console.error(message);
    return process.exit(1) as never;
  },
): z.infer<T> {
  const result = schema.safeParse(source);

  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    return onInvalid(`Invalid environment configuration:\n${formatted}`);
  }

  return result.data;
}
