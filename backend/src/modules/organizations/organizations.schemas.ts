import { ROLES } from "@job-scheduler/shared";
import { z } from "zod";

const slugSchema = z
  .string()
  .min(2)
  .max(63)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Slug must be lowercase, alphanumeric, hyphen-separated");

export const createOrganizationSchema = z.object({
  body: z.object({
    name: z.string().min(1).max(200),
    slug: slugSchema,
  }),
});

export const updateOrganizationSchema = z.object({
  params: z.object({ organizationId: z.string().uuid() }),
  body: z
    .object({
      name: z.string().min(1).max(200).optional(),
      slug: slugSchema.optional(),
    })
    .refine((data) => data.name !== undefined || data.slug !== undefined, {
      message: "At least one of name or slug must be provided",
    }),
});

export const organizationIdParamSchema = z.object({
  params: z.object({ organizationId: z.string().uuid() }),
});

export const inviteMemberSchema = z.object({
  params: z.object({ organizationId: z.string().uuid() }),
  body: z.object({
    email: z.string().email(),
    role: z.enum(ROLES),
  }),
});

export const updateMemberRoleSchema = z.object({
  params: z.object({ organizationId: z.string().uuid(), membershipId: z.string().uuid() }),
  body: z.object({ role: z.enum(ROLES) }),
});

export const removeMemberSchema = z.object({
  params: z.object({ organizationId: z.string().uuid(), membershipId: z.string().uuid() }),
});
