import { Router, type Router as RouterType } from "express";
import { asyncHandler } from "../../lib/async-handler.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { PrismaRecurringScheduleRepository } from "./recurring-schedules.repository.prisma.js";
import {
  createRecurringScheduleSchema,
  projectScopedParamsSchema,
  scheduleParamsSchema,
} from "./recurring-schedules.schemas.js";
import { RecurringScheduleService } from "./recurring-schedules.service.js";

const scheduleService = new RecurringScheduleService(new PrismaRecurringScheduleRepository());

export const recurringSchedulesRouter: RouterType = Router({ mergeParams: true });
recurringSchedulesRouter.use(authenticate);

recurringSchedulesRouter.post(
  "/",
  validate(createRecurringScheduleSchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    const schedule = await scheduleService.create(
      req.user!.id,
      req.params.organizationId as string,
      req.params.projectId as string,
      req.body,
    );
    res.status(201).json({ recurringSchedule: schedule });
  }),
);

recurringSchedulesRouter.get(
  "/",
  validate(projectScopedParamsSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const schedules = await scheduleService.list(req.params.projectId as string);
    res.status(200).json({ recurringSchedules: schedules });
  }),
);

recurringSchedulesRouter.get(
  "/:scheduleId",
  validate(scheduleParamsSchema),
  requireRole("VIEWER"),
  asyncHandler(async (req, res) => {
    const schedule = await scheduleService.getById(
      req.params.projectId as string,
      req.params.scheduleId as string,
    );
    res.status(200).json({ recurringSchedule: schedule });
  }),
);

recurringSchedulesRouter.post(
  "/:scheduleId/enable",
  validate(scheduleParamsSchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    const schedule = await scheduleService.setEnabled(
      req.user!.id,
      req.params.organizationId as string,
      req.params.projectId as string,
      req.params.scheduleId as string,
      true,
    );
    res.status(200).json({ recurringSchedule: schedule });
  }),
);

recurringSchedulesRouter.post(
  "/:scheduleId/disable",
  validate(scheduleParamsSchema),
  requireRole("OPERATOR"),
  asyncHandler(async (req, res) => {
    const schedule = await scheduleService.setEnabled(
      req.user!.id,
      req.params.organizationId as string,
      req.params.projectId as string,
      req.params.scheduleId as string,
      false,
    );
    res.status(200).json({ recurringSchedule: schedule });
  }),
);

recurringSchedulesRouter.delete(
  "/:scheduleId",
  validate(scheduleParamsSchema),
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    await scheduleService.delete(
      req.user!.id,
      req.params.organizationId as string,
      req.params.projectId as string,
      req.params.scheduleId as string,
    );
    res.status(204).send();
  }),
);
