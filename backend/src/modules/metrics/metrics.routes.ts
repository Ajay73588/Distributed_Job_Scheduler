import {
  getDeadLetterQueueDepth,
  getJobStatusCounts,
  getQueueDepths,
  getThroughput,
  getWorkerHealthSummary,
} from "@job-scheduler/database";
import { Router, type Router as RouterType } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";

const overviewSchema = z.object({
  params: z.object({ organizationId: z.string().uuid() }),
  query: z.object({ windowMinutes: z.coerce.number().int().min(1).max(10_080).default(60) }),
});

export const metricsRouter: RouterType = Router({ mergeParams: true });
metricsRouter.use(authenticate);

metricsRouter.get(
  "/overview",
  validate(overviewSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const organizationId = req.params.organizationId as string;
    const { windowMinutes } = req.query as unknown as { windowMinutes: number };

    // Independent queries, fetched in parallel - none depend on another's
    // result, so there's no reason to pay their latency sequentially.
    const [jobStatusCounts, queueDepths, workerHealth, throughput, deadLetterDepth] = await Promise.all([
      getJobStatusCounts(organizationId),
      getQueueDepths(organizationId),
      getWorkerHealthSummary(organizationId),
      getThroughput(organizationId, windowMinutes),
      getDeadLetterQueueDepth(organizationId),
    ]);

    res.status(200).json({ jobStatusCounts, queueDepths, workerHealth, throughput, deadLetterDepth });
  }),
);
