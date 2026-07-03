import { JOB_STATUSES } from "@job-scheduler/shared";
import { z } from "zod";

export const queueScopedParamsSchema = z.object({
  params: z.object({
    organizationId: z.string().uuid(),
    projectId: z.string().uuid(),
    queueId: z.string().uuid(),
  }),
});

export const createJobSchema = z.object({
  params: z.object({
    organizationId: z.string().uuid(),
    projectId: z.string().uuid(),
    queueId: z.string().uuid(),
  }),
  body: z.object({
    type: z.string().min(1).max(200),
    payload: z.unknown(),
    priority: z.number().int().min(0).max(100).optional(),
    scheduledAt: z.coerce.date().optional(),
    idempotencyKey: z.string().min(1).max(255).optional(),
    batchId: z.string().uuid().optional(),
  }),
});

export const listJobsQuerySchema = z.object({
  params: z.object({
    organizationId: z.string().uuid(),
    projectId: z.string().uuid(),
    queueId: z.string().uuid(),
  }),
  query: z.object({
    status: z.enum(JOB_STATUSES).optional(),
    type: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().uuid().optional(),
  }),
});

export const jobParamsSchema = z.object({
  params: z.object({ organizationId: z.string().uuid(), jobId: z.string().uuid() }),
});

export const acknowledgeDlqSchema = z.object({
  params: z.object({ organizationId: z.string().uuid(), jobId: z.string().uuid() }),
  body: z.object({ resolutionNote: z.string().max(2000).optional() }),
});
