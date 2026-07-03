import { getExecutionLogsForJob } from "@job-scheduler/database";
import { Router, type Router as RouterType } from "express";
import { asyncHandler } from "../../lib/async-handler.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { jobService } from "../jobs/jobs.routes.js";
import { jobParamsSchema } from "../jobs/jobs.schemas.js";

// Mounted at /api/organizations/:organizationId/jobs (sibling routes to
// job-by-id.routes.ts) - kept in its own file since execution-log
// history is a distinct read concern from job lifecycle mutations.
export const executionLogsRouter: RouterType = Router({ mergeParams: true });
executionLogsRouter.use(authenticate);

executionLogsRouter.get(
  "/:jobId/logs",
  validate(jobParamsSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const organizationId = req.params.organizationId as string;
    const jobId = req.params.jobId as string;

    // Confirms the job belongs to this org before returning its logs -
    // tenant isolation, not just an existence check.
    await jobService.getById(organizationId, jobId);

    const logs = await getExecutionLogsForJob(jobId);
    res.status(200).json({ executionLogs: logs });
  }),
);
