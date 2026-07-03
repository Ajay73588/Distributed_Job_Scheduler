import { Router, type Router as RouterType } from "express";
import { asyncHandler } from "../../lib/async-handler.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { PrismaQueueRepository } from "./queues.repository.prisma.js";
import {
  createQueueSchema,
  projectScopedParamsSchema,
  queueParamsSchema,
  updateQueueSchema,
} from "./queues.schemas.js";
import { QueueService } from "./queues.service.js";

const queueService = new QueueService(new PrismaQueueRepository());

export const queuesRouter: RouterType = Router({ mergeParams: true });
queuesRouter.use(authenticate);

queuesRouter.post(
  "/",
  validate(createQueueSchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    const queue = await queueService.create(
      req.user!.id,
      req.params.organizationId as string,
      req.params.projectId as string,
      req.body,
    );
    res.status(201).json({ queue });
  }),
);

queuesRouter.get(
  "/",
  validate(projectScopedParamsSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const queues = await queueService.list(req.params.projectId as string);
    res.status(200).json({ queues });
  }),
);

queuesRouter.get(
  "/:queueId",
  validate(queueParamsSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const queue = await queueService.getById(req.params.projectId as string, req.params.queueId as string);
    res.status(200).json({ queue });
  }),
);

queuesRouter.patch(
  "/:queueId",
  validate(updateQueueSchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    const queue = await queueService.update(
      req.user!.id,
      req.params.organizationId as string,
      req.params.projectId as string,
      req.params.queueId as string,
      req.body,
    );
    res.status(200).json({ queue });
  }),
);

queuesRouter.post(
  "/:queueId/pause",
  validate(queueParamsSchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    const queue = await queueService.pause(
      req.user!.id,
      req.params.organizationId as string,
      req.params.projectId as string,
      req.params.queueId as string,
    );
    res.status(200).json({ queue });
  }),
);

queuesRouter.post(
  "/:queueId/resume",
  validate(queueParamsSchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    const queue = await queueService.resume(
      req.user!.id,
      req.params.organizationId as string,
      req.params.projectId as string,
      req.params.queueId as string,
    );
    res.status(200).json({ queue });
  }),
);

queuesRouter.delete(
  "/:queueId",
  validate(queueParamsSchema),
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    await queueService.delete(
      req.user!.id,
      req.params.organizationId as string,
      req.params.projectId as string,
      req.params.queueId as string,
    );
    res.status(204).send();
  }),
);
