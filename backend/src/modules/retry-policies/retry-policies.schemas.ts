import { BACKOFF_STRATEGIES } from "@job-scheduler/shared";
import { z } from "zod";

const nameSchema = z.string().min(1).max(100);

export const projectScopedParamsSchema = z.object({
  params: z.object({ organizationId: z.string().uuid(), projectId: z.string().uuid() }),
});

export const createRetryPolicySchema = z.object({
  params: z.object({ organizationId: z.string().uuid(), projectId: z.string().uuid() }),
  body: z.object({
    name: nameSchema,
    maxAttempts: z.number().int().min(1).max(50).default(5),
    backoffStrategy: z.enum(BACKOFF_STRATEGIES).default("EXPONENTIAL"),
    baseDelayMs: z.number().int().min(0).default(1000),
    maxDelayMs: z.number().int().min(0).default(300_000),
    retryableErrors: z.array(z.string()).default([]),
  }),
});

export const retryPolicyParamsSchema = z.object({
  params: z.object({
    organizationId: z.string().uuid(),
    projectId: z.string().uuid(),
    policyId: z.string().uuid(),
  }),
});

export const updateRetryPolicySchema = z.object({
  params: z.object({
    organizationId: z.string().uuid(),
    projectId: z.string().uuid(),
    policyId: z.string().uuid(),
  }),
  body: z.object({
    name: nameSchema.optional(),
    maxAttempts: z.number().int().min(1).max(50).optional(),
    backoffStrategy: z.enum(BACKOFF_STRATEGIES).optional(),
    baseDelayMs: z.number().int().min(0).optional(),
    maxDelayMs: z.number().int().min(0).optional(),
    retryableErrors: z.array(z.string()).optional(),
  }),
});
