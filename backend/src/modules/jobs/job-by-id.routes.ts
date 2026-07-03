import { Router, type Router as RouterType } from "express";
import { asyncHandler } from "../../lib/async-handler.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { acknowledgeDlqSchema, jobParamsSchema } from "./jobs.schemas.js";
import { jobService } from "./jobs.routes.js";

// Mounted at /api/organizations/:organizationId/jobs - jobs are addressed
// directly by ID here, since a job's queue is an implementation detail
// once you already know the job's UUID (unlike creation/listing, which
// are naturally queue-scoped operations in jobs.routes.ts).
export const jobByIdRouter: RouterType = Router({ mergeParams: true });
jobByIdRouter.use(authenticate);

jobByIdRouter.get(
  "/:jobId",
  validate(jobParamsSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const job = await jobService.getById(req.params.organizationId as string, req.params.jobId as string);
    res.status(200).json({ job });
  }),
);

jobByIdRouter.post(
  "/:jobId/cancel",
  validate(jobParamsSchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    const job = await jobService.cancel(
      req.user!.id,
      req.params.organizationId as string,
      req.params.jobId as string,
    );
    res.status(200).json({ job });
  }),
);

jobByIdRouter.post(
  "/:jobId/requeue",
  validate(jobParamsSchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    const job = await jobService.requeueFromDeadLetter(
      req.user!.id,
      req.params.organizationId as string,
      req.params.jobId as string,
    );
    res.status(200).json({ job });
  }),
);

jobByIdRouter.post(
  "/:jobId/acknowledge-dlq",
  validate(acknowledgeDlqSchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    await jobService.acknowledgeDeadLetter(
      req.user!.id,
      req.params.organizationId as string,
      req.params.jobId as string,
      req.body.resolutionNote,
    );
    res.status(204).send();
  }),
);
