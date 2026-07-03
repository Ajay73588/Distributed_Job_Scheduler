import { randomUUID } from "node:crypto";
import type { AuditEntry } from "../../lib/audit.js";
import type {
  CreateRecurringScheduleInput,
  RecurringScheduleEntity,
  RecurringScheduleRepository,
} from "../../modules/recurring-schedules/recurring-schedules.types.js";

export class FakeRecurringScheduleRepository implements RecurringScheduleRepository {
  private schedules = new Map<string, RecurringScheduleEntity>();
  auditLog: AuditEntry[] = [];

  async create(
    organizationId: string,
    projectId: string,
    input: CreateRecurringScheduleInput,
    nextRunAt: Date,
  ): Promise<RecurringScheduleEntity> {
    const now = new Date();
    const schedule: RecurringScheduleEntity = {
      id: randomUUID(),
      name: input.name,
      cronExpression: input.cronExpression,
      jobType: input.jobType,
      payloadTemplate: input.payloadTemplate,
      priority: input.priority ?? 0,
      timezone: input.timezone ?? "UTC",
      enabled: true,
      lastRunAt: null,
      nextRunAt,
      queueId: input.queueId,
      organizationId,
      projectId,
      createdAt: now,
      updatedAt: now,
    };
    this.schedules.set(schedule.id, schedule);
    return schedule;
  }

  async findById(projectId: string, scheduleId: string): Promise<RecurringScheduleEntity | null> {
    const s = this.schedules.get(scheduleId);
    return s && s.projectId === projectId ? s : null;
  }

  async findByName(projectId: string, name: string): Promise<RecurringScheduleEntity | null> {
    for (const s of this.schedules.values()) {
      if (s.projectId === projectId && s.name === name) return s;
    }
    return null;
  }

  async list(projectId: string): Promise<RecurringScheduleEntity[]> {
    return [...this.schedules.values()].filter((s) => s.projectId === projectId);
  }

  async setEnabled(scheduleId: string, enabled: boolean): Promise<RecurringScheduleEntity> {
    const s = this.schedules.get(scheduleId);
    if (!s) throw new Error("not found");
    const updated = { ...s, enabled };
    this.schedules.set(scheduleId, updated);
    return updated;
  }

  async delete(scheduleId: string): Promise<void> {
    this.schedules.delete(scheduleId);
  }

  async writeAuditLog(entry: AuditEntry): Promise<void> {
    this.auditLog.push(entry);
  }
}
