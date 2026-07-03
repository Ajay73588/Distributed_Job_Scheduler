import { Router, type Router as RouterType } from "express";
import { asyncHandler } from "../../lib/async-handler.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { PrismaQueueRepository } from "../queues/queues.repository.prisma.js";
import { QueueService } from "../queues/queues.service.js";
import { PrismaRetryPolicyRepository } from "../retry-policies/retry-policies.repository.prisma.js";
import { RetryPolicyService } from "../retry-policies/retry-policies.service.js";
import { createJobSchema, listJobsQuerySchema } from "./jobs.schemas.js";
import { PrismaJobRepository } from "./jobs.repository.prisma.js";
import { JobService } from "./jobs.service.js";
import { DEFAULT_RETRY_POLICY, type SnapshottedRetryPolicy } from "./jobs.types.js";

export const jobService = new JobService(new PrismaJobRepository());
const queueService = new QueueService(new PrismaQueueRepository());
const retryPolicyService = new RetryPolicyService(new PrismaRetryPolicyRepository());

export const jobsUnderQueueRouter: RouterType = Router({ mergeParams: true });
jobsUnderQueueRouter.use(authenticate);

async function resolveRetryPolicyForQueue(
  projectId: string,
  queueDefaultRetryPolicyId: string | null,
): Promise<SnapshottedRetryPolicy> {
  if (!queueDefaultRetryPolicyId) return DEFAULT_RETRY_POLICY;
  const policy = await retryPolicyService.getById(projectId, queueDefaultRetryPolicyId);
  return {
    maxAttempts: policy.maxAttempts,
    backoffStrategy: policy.backoffStrategy,
    baseDelayMs: policy.baseDelayMs,
    maxDelayMs: policy.maxDelayMs,
    retryableErrors: policy.retryableErrors,
  };
}

jobsUnderQueueRouter.post(
  "/",
  validate(createJobSchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    const organizationId = req.params.organizationId as string;
    const projectId = req.params.projectId as string;
    const queueId = req.params.queueId as string;

    // Confirms the queue exists and belongs to this org/project before
    // any job is created against it - defense-in-depth beyond requireRole.
    const queue = await queueService.getById(projectId, queueId);
    const retryPolicy = await resolveRetryPolicyForQueue(projectId, queue.defaultRetryPolicyId);

    const result = await jobService.submit(
      req.user!.id,
      organizationId,
      projectId,
      queueId,
      req.body,
      retryPolicy,
    );

    res
      .status(result.deduplicated ? 200 : 201)
      .json({ job: result.job, deduplicated: result.deduplicated });
  }),
);

jobsUnderQueueRouter.get(
  "/",
  validate(listJobsQuerySchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const queueId = req.params.queueId as string;
    const { status, type, limit, cursor } = req.query as unknown as {
      status?: string;
      type?: string;
      limit: number;
      cursor?: string;
    };
    const jobs = await jobService.list(queueId, {
      ...(status ? { status: status as never } : {}),
      ...(type ? { type } : {}),
      limit,
      ...(cursor ? { cursor } : {}),
    });
    res.status(200).json({ jobs });
  }),
);
