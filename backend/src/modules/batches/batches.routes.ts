import { Router, type Router as RouterType } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { PrismaBatchRepository } from "./batches.repository.prisma.js";
import { BatchService } from "./batches.service.js";

const batchService = new BatchService(new PrismaBatchRepository());

const createBatchSchema = z.object({
  params: z.object({ organizationId: z.string().uuid(), projectId: z.string().uuid() }),
  body: z.object({ name: z.string().min(1).max(200) }),
});

// Mounted under projects for creation (a batch belongs to a project,
// same as a queue does), and separately by ID under the organization
// for status lookups - same pattern as jobs.routes.ts / job-by-id.routes.ts.
export const batchesUnderProjectRouter: RouterType = Router({ mergeParams: true });
batchesUnderProjectRouter.use(authenticate);

batchesUnderProjectRouter.post(
  "/",
  validate(createBatchSchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    const batch = await batchService.create(
      req.params.organizationId as string,
      req.params.projectId as string,
      req.body.name,
    );
    res.status(201).json({ batch });
  }),
);

const batchParamsSchema = z.object({
  params: z.object({ organizationId: z.string().uuid(), batchId: z.string().uuid() }),
});

export const batchByIdRouter: RouterType = Router({ mergeParams: true });
batchByIdRouter.use(authenticate);

batchByIdRouter.get(
  "/:batchId",
  validate(batchParamsSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const summary = await batchService.getStatus(
      req.params.organizationId as string,
      req.params.batchId as string,
    );
    res.status(200).json(summary);
  }),
);
