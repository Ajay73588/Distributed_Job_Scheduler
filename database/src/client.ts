/**
 * The shared PrismaClient singleton itself. Kept in its own module
 * (rather than inline in index.ts) so other modules within this package
 * - like job-execution.ts - can import `prisma`/`Prisma` directly without
 * a self-referential import through the package's own barrel file.
 */
import { PrismaClient } from "../generated/client/index.js";

declare global {
  // eslint-disable-next-line no-var -- intentional global for dev hot-reload guard
  var __jobSchedulerPrisma: PrismaClient | undefined;
}

/**
 * In development, tsx/ts-node-style watch-mode reloading can otherwise spin
 * up a new PrismaClient (and a new connection pool) on every file save,
 * eventually exhausting Postgres's max_connections. Caching the instance
 * on `globalThis` survives module reloads within the same process.
 */
function createPrismaClient(): PrismaClient {
  return new PrismaClient({
    log:
      process.env.NODE_ENV === "production"
        ? ["warn", "error"]
        : ["query", "warn", "error"],
  });
}

export const prisma: PrismaClient = globalThis.__jobSchedulerPrisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalThis.__jobSchedulerPrisma = prisma;
}

/** Gracefully closes the underlying connection pool. Call on process shutdown. */
export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}

export * from "../generated/client/index.js";
