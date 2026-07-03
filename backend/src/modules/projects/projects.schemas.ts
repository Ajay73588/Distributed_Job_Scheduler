import { z } from "zod";

const slugSchema = z
  .string()
  .min(2)
  .max(63)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Slug must be lowercase, alphanumeric, hyphen-separated");

export const orgScopedParamsSchema = z.object({
  params: z.object({ organizationId: z.string().uuid() }),
});

export const createProjectSchema = z.object({
  params: z.object({ organizationId: z.string().uuid() }),
  body: z.object({ name: z.string().min(1).max(200), slug: slugSchema }),
});

export const projectParamsSchema = z.object({
  params: z.object({ organizationId: z.string().uuid(), projectId: z.string().uuid() }),
});

export const updateProjectSchema = z.object({
  params: z.object({ organizationId: z.string().uuid(), projectId: z.string().uuid() }),
  body: z
    .object({ name: z.string().min(1).max(200).optional(), slug: slugSchema.optional() })
    .refine((data) => data.name !== undefined || data.slug !== undefined, {
      message: "At least one of name or slug must be provided",
    }),
});
