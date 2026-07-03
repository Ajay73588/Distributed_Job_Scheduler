import { listDeadLetterJobs } from "@job-scheduler/database";
import { Router, type Router as RouterType } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";

const listSchema = z.object({
  params: z.object({ organizationId: z.string().uuid() }),
  query: z.object({ resolved: z.enum(["true", "false"]).optional() }),
});

export const deadLetterQueueRouter: RouterType = Router({ mergeParams: true });
deadLetterQueueRouter.use(authenticate);

deadLetterQueueRouter.get(
  "/",
  validate(listSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const organizationId = req.params.organizationId as string;
    const { resolved } = req.query as unknown as { resolved?: "true" | "false" };

    const entries = await listDeadLetterJobs(
      organizationId,
      resolved === undefined ? undefined : resolved === "true",
    );
    res.status(200).json({ deadLetterEntries: entries });
  }),
);
