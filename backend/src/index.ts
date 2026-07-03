/**
 * Backend process entry point.
 *
 * Responsible for: loading/validating config, starting the HTTP server,
 * and handling graceful shutdown (overview: "Graceful Shutdown" applies
 * to the API layer too, not just workers - in-flight requests should
 * finish before the process exits on deploy).
 */
import { disconnectDatabase } from "@job-scheduler/database";
import { createApp } from "./app.js";
import { getEnv } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { startScheduler } from "./scheduler/scheduler-process.js";

const env = getEnv();
const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, "Backend API listening");
});

const stopScheduler = startScheduler(env.SCHEDULER_INTERVAL_MS);
logger.info({ intervalMs: env.SCHEDULER_INTERVAL_MS }, "Scheduler started");

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "Shutdown signal received, closing server gracefully");
  stopScheduler();

  server.close(async (err) => {
    if (err) {
      logger.error({ err }, "Error while closing HTTP server");
    }
    await disconnectDatabase();
    logger.info("Shutdown complete");
    process.exit(err ? 1 : 0);
  });

  // Safety net: if connections don't drain within 10s, force-exit rather
  // than hang the deploy/restart indefinitely.
  setTimeout(() => {
    logger.warn("Forced shutdown after 10s timeout");
    process.exit(1);
  }, 10_000).unref();
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
