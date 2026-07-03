import { Router, type Router as RouterType } from "express";
import { asyncHandler } from "../../lib/async-handler.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { PrismaOrganizationRepository } from "./organizations.repository.prisma.js";
import {
  createOrganizationSchema,
  inviteMemberSchema,
  organizationIdParamSchema,
  removeMemberSchema,
  updateMemberRoleSchema,
  updateOrganizationSchema,
} from "./organizations.schemas.js";
import { OrganizationService } from "./organizations.service.js";

const organizationService = new OrganizationService(new PrismaOrganizationRepository());

export const organizationsRouter: RouterType = Router();

// Every route below requires a valid access token; RBAC is layered on
// top per-route via requireRole, since the minimum role differs by action.
organizationsRouter.use(authenticate);

organizationsRouter.post(
  "/",
  validate(createOrganizationSchema),
  asyncHandler(async (req, res) => {
    // No requireRole here by design: creating a NEW organization can't be
    // gated on membership in that (not-yet-existing) organization. Any
    // authenticated user may create one, becoming its first ADMIN.
    const result = await organizationService.create(req.user!.id, req.body);
    res.status(201).json(result);
  }),
);

organizationsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const organizations = await organizationService.listForUser(req.user!.id);
    res.status(200).json({ organizations });
  }),
);

organizationsRouter.get(
  "/:organizationId",
  validate(organizationIdParamSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const organization = await organizationService.getById(req.params.organizationId as string);
    res.status(200).json({ organization });
  }),
);

organizationsRouter.patch(
  "/:organizationId",
  validate(updateOrganizationSchema),
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const organization = await organizationService.update(
      req.user!.id,
      req.params.organizationId as string,
      req.body,
    );
    res.status(200).json({ organization });
  }),
);

organizationsRouter.delete(
  "/:organizationId",
  validate(organizationIdParamSchema),
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    await organizationService.delete(req.user!.id, req.params.organizationId as string);
    res.status(204).send();
  }),
);

organizationsRouter.get(
  "/:organizationId/members",
  validate(organizationIdParamSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const members = await organizationService.listMembers(req.params.organizationId as string);
    res.status(200).json({ members });
  }),
);

organizationsRouter.post(
  "/:organizationId/members",
  validate(inviteMemberSchema),
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const membership = await organizationService.inviteMember(
      req.user!.id,
      req.params.organizationId as string,
      req.body,
    );
    res.status(201).json({ membership });
  }),
);

organizationsRouter.patch(
  "/:organizationId/members/:membershipId",
  validate(updateMemberRoleSchema),
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const membership = await organizationService.updateMemberRole(
      req.user!.id,
      req.params.organizationId as string,
      req.params.membershipId as string,
      req.body.role,
    );
    res.status(200).json({ membership });
  }),
);

organizationsRouter.delete(
  "/:organizationId/members/:membershipId",
  validate(removeMemberSchema),
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    await organizationService.removeMember(
      req.user!.id,
      req.params.organizationId as string,
      req.params.membershipId as string,
    );
    res.status(204).send();
  }),
);
