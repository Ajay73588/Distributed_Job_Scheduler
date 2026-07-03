import { ConflictError, NotFoundError } from "@job-scheduler/shared";
import { computeNextRunAt } from "../../scheduler/cron.js";
import type {
  CreateRecurringScheduleInput,
  RecurringScheduleEntity,
  RecurringScheduleRepository,
} from "./recurring-schedules.types.js";

export class RecurringScheduleService {
  constructor(private readonly repo: RecurringScheduleRepository) {}

  async create(
    actorUserId: string,
    organizationId: string,
    projectId: string,
    input: CreateRecurringScheduleInput,
  ): Promise<RecurringScheduleEntity> {
    const existing = await this.repo.findByName(projectId, input.name);
    if (existing) {
      throw new ConflictError(`A recurring schedule named "${input.name}" already exists in this project`);
    }

    // computeNextRunAt throws ValidationError for a malformed cron
    // expression - validated here, before anything is persisted.
    const nextRunAt = computeNextRunAt(input.cronExpression, input.timezone ?? "UTC");

    const schedule = await this.repo.create(organizationId, projectId, input, nextRunAt);
    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "recurring_schedule.created",
      targetType: "RecurringJobSchedule",
      targetId: schedule.id,
    });
    return schedule;
  }

  async list(projectId: string): Promise<RecurringScheduleEntity[]> {
    return this.repo.list(projectId);
  }

  async getById(projectId: string, scheduleId: string): Promise<RecurringScheduleEntity> {
    const schedule = await this.repo.findById(projectId, scheduleId);
    if (!schedule) throw new NotFoundError("RecurringJobSchedule", scheduleId);
    return schedule;
  }

  async setEnabled(
    actorUserId: string,
    organizationId: string,
    projectId: string,
    scheduleId: string,
    enabled: boolean,
  ): Promise<RecurringScheduleEntity> {
    await this.getById(projectId, scheduleId);
    const updated = await this.repo.setEnabled(scheduleId, enabled);
    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: enabled ? "recurring_schedule.enabled" : "recurring_schedule.disabled",
      targetType: "RecurringJobSchedule",
      targetId: scheduleId,
    });
    return updated;
  }

  async delete(
    actorUserId: string,
    organizationId: string,
    projectId: string,
    scheduleId: string,
  ): Promise<void> {
    await this.getById(projectId, scheduleId);
    await this.repo.delete(scheduleId);
    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "recurring_schedule.deleted",
      targetType: "RecurringJobSchedule",
      targetId: scheduleId,
    });
  }
}
