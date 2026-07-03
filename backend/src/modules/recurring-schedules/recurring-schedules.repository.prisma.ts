import { Prisma, prisma } from "@job-scheduler/database";
import { recordAuditLog, type AuditEntry } from "../../lib/audit.js";
import type {
  CreateRecurringScheduleInput,
  RecurringScheduleEntity,
  RecurringScheduleRepository,
} from "./recurring-schedules.types.js";

export class PrismaRecurringScheduleRepository implements RecurringScheduleRepository {
  async create(
    organizationId: string,
    projectId: string,
    input: CreateRecurringScheduleInput,
    nextRunAt: Date,
  ): Promise<RecurringScheduleEntity> {
    return prisma.recurringJobSchedule.create({
      data: {
        name: input.name,
        cronExpression: input.cronExpression,
        jobType: input.jobType,
        payloadTemplate: input.payloadTemplate as Prisma.InputJsonValue,
        priority: input.priority ?? 0,
        timezone: input.timezone ?? "UTC",
        queueId: input.queueId,
        organizationId,
        projectId,
        nextRunAt,
      },
    });
  }

  async findById(projectId: string, scheduleId: string): Promise<RecurringScheduleEntity | null> {
    return prisma.recurringJobSchedule.findFirst({ where: { id: scheduleId, projectId } });
  }

  async findByName(projectId: string, name: string): Promise<RecurringScheduleEntity | null> {
    return prisma.recurringJobSchedule.findFirst({ where: { projectId, name } });
  }

  async list(projectId: string): Promise<RecurringScheduleEntity[]> {
    return prisma.recurringJobSchedule.findMany({ where: { projectId }, orderBy: { name: "asc" } });
  }

  async setEnabled(scheduleId: string, enabled: boolean): Promise<RecurringScheduleEntity> {
    return prisma.recurringJobSchedule.update({ where: { id: scheduleId }, data: { enabled } });
  }

  async delete(scheduleId: string): Promise<void> {
    await prisma.recurringJobSchedule.delete({ where: { id: scheduleId } });
  }

  async writeAuditLog(entry: AuditEntry): Promise<void> {
    await recordAuditLog(entry);
  }
}
