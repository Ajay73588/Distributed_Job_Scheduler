import { Router, type Router as RouterType } from "express";
import { asyncHandler } from "../../lib/async-handler.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { PrismaProjectRepository } from "./projects.repository.prisma.js";
import {
  createProjectSchema,
  orgScopedParamsSchema,
  projectParamsSchema,
  updateProjectSchema,
} from "./projects.schemas.js";
import { ProjectService } from "./projects.service.js";

const projectService = new ProjectService(new PrismaProjectRepository());

// mergeParams: true - this router is mounted at
// /api/organizations/:organizationId/projects, and needs :organizationId
// from the parent path for requireRole and tenant-scoped queries.
export const projectsRouter: RouterType = Router({ mergeParams: true });

projectsRouter.use(authenticate);

projectsRouter.post(
  "/",
  validate(createProjectSchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    const project = await projectService.create(
      req.user!.id,
      req.params.organizationId as string,
      req.body,
    );
    res.status(201).json({ project });
  }),
);

projectsRouter.get(
  "/",
  validate(orgScopedParamsSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const projects = await projectService.list(req.params.organizationId as string);
    res.status(200).json({ projects });
  }),
);

projectsRouter.get(
  "/:projectId",
  validate(projectParamsSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const project = await projectService.getById(
      req.params.organizationId as string,
      req.params.projectId as string,
    );
    res.status(200).json({ project });
  }),
);

projectsRouter.patch(
  "/:projectId",
  validate(updateProjectSchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    const project = await projectService.update(
      req.user!.id,
      req.params.organizationId as string,
      req.params.projectId as string,
      req.body,
    );
    res.status(200).json({ project });
  }),
);

projectsRouter.delete(
  "/:projectId",
  validate(projectParamsSchema),
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    await projectService.delete(
      req.user!.id,
      req.params.organizationId as string,
      req.params.projectId as string,
    );
    res.status(204).send();
  }),
);
