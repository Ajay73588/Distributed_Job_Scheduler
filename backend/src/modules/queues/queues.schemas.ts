import { z } from "zod";

const nameSchema = z.string().min(1).max(100);

export const projectScopedParamsSchema = z.object({
  params: z.object({ organizationId: z.string().uuid(), projectId: z.string().uuid() }),
});

export const createQueueSchema = z.object({
  params: z.object({ organizationId: z.string().uuid(), projectId: z.string().uuid() }),
  body: z.object({
    name: nameSchema,
    priority: z.number().int().min(0).max(100).optional(),
    defaultRetryPolicyId: z.string().uuid().nullable().optional(),
  }),
});

export const queueParamsSchema = z.object({
  params: z.object({
    organizationId: z.string().uuid(),
    projectId: z.string().uuid(),
    queueId: z.string().uuid(),
  }),
});

export const updateQueueSchema = z.object({
  params: z.object({
    organizationId: z.string().uuid(),
    projectId: z.string().uuid(),
    queueId: z.string().uuid(),
  }),
  body: z.object({
    name: nameSchema.optional(),
    priority: z.number().int().min(0).max(100).optional(),
    defaultRetryPolicyId: z.string().uuid().nullable().optional(),
  }),
});
