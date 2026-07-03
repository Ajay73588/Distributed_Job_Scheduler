import cors from "cors";
import express, { type Express } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { getEnv } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { batchByIdRouter, batchesUnderProjectRouter } from "./modules/batches/batches.routes.js";
import { deadLetterQueueRouter } from "./modules/dead-letter-queue/dead-letter-queue.routes.js";
import { executionLogsRouter } from "./modules/execution-logs/execution-logs.routes.js";
import { jobByIdRouter } from "./modules/jobs/job-by-id.routes.js";
import { jobsUnderQueueRouter } from "./modules/jobs/jobs.routes.js";
import { metricsRouter } from "./modules/metrics/metrics.routes.js";
import { organizationsRouter } from "./modules/organizations/organizations.routes.js";
import { projectsRouter } from "./modules/projects/projects.routes.js";
import { queuesRouter } from "./modules/queues/queues.routes.js";
import { recurringSchedulesRouter } from "./modules/recurring-schedules/recurring-schedules.routes.js";
import { retryPoliciesRouter } from "./modules/retry-policies/retry-policies.routes.js";
import { workersRouter } from "./modules/workers/workers.routes.js";

export function createApp(): Express {
  const env = getEnv();
  const app = express();

  // Security headers on every response (overview: "Secure APIs").
  app.use(helmet());

  // Only the configured frontend origin may make credentialed requests.
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));

  app.use(express.json({ limit: "1mb" }));

  // Global rate limit as a baseline defense-in-depth layer; auth routes
  // additionally apply their own stricter limiter (see auth.routes.ts).
  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      limit: 300,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/organizations", organizationsRouter);
  app.use("/api/organizations/:organizationId/projects", projectsRouter);
  app.use("/api/organizations/:organizationId/projects/:projectId/retry-policies", retryPoliciesRouter);
  app.use("/api/organizations/:organizationId/projects/:projectId/queues", queuesRouter);
  app.use("/api/organizations/:organizationId/projects/:projectId/batches", batchesUnderProjectRouter);
  app.use("/api/organizations/:organizationId/batches", batchByIdRouter);
  app.use(
    "/api/organizations/:organizationId/projects/:projectId/recurring-schedules",
    recurringSchedulesRouter,
  );
  app.use(
    "/api/organizations/:organizationId/projects/:projectId/queues/:queueId/jobs",
    jobsUnderQueueRouter,
  );
  app.use("/api/organizations/:organizationId/jobs", jobByIdRouter);
  app.use("/api/organizations/:organizationId/jobs", executionLogsRouter);
  app.use("/api/organizations/:organizationId/workers", workersRouter);
  app.use("/api/organizations/:organizationId/metrics", metricsRouter);
  app.use("/api/organizations/:organizationId/dead-letter-jobs", deadLetterQueueRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
