import { listWorkersForOrganization } from "@job-scheduler/database";
import { Router, type Router as RouterType } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";

const orgParamsSchema = z.object({ params: z.object({ organizationId: z.string().uuid() }) });

export const workersRouter: RouterType = Router({ mergeParams: true });
workersRouter.use(authenticate);

workersRouter.get(
  "/",
  validate(orgParamsSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const workers = await listWorkersForOrganization(req.params.organizationId as string);
    res.status(200).json({ workers });
  }),
);
