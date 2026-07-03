import { z } from "zod";

export const projectScopedParamsSchema = z.object({
  params: z.object({ organizationId: z.string().uuid(), projectId: z.string().uuid() }),
});

export const createRecurringScheduleSchema = z.object({
  params: z.object({ organizationId: z.string().uuid(), projectId: z.string().uuid() }),
  body: z.object({
    name: z.string().min(1).max(100),
    cronExpression: z.string().min(1),
    jobType: z.string().min(1).max(200),
    payloadTemplate: z.unknown(),
    priority: z.number().int().min(0).max(100).optional(),
    timezone: z.string().optional(),
    queueId: z.string().uuid(),
  }),
});

export const scheduleParamsSchema = z.object({
  params: z.object({
    organizationId: z.string().uuid(),
    projectId: z.string().uuid(),
    scheduleId: z.string().uuid(),
  }),
});
