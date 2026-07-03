import type { AuditEntry } from "../../lib/audit.js";

export interface RecurringScheduleEntity {
  id: string;
  name: string;
  cronExpression: string;
  jobType: string;
  payloadTemplate: unknown;
  priority: number;
  timezone: string;
  enabled: boolean;
  lastRunAt: Date | null;
  nextRunAt: Date;
  queueId: string;
  organizationId: string;
  projectId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateRecurringScheduleInput {
  name: string;
  cronExpression: string;
  jobType: string;
  payloadTemplate: unknown;
  priority?: number;
  timezone?: string;
  queueId: string;
}

export interface RecurringScheduleRepository {
  create(
    organizationId: string,
    projectId: string,
    input: CreateRecurringScheduleInput,
    nextRunAt: Date,
  ): Promise<RecurringScheduleEntity>;
  findById(projectId: string, scheduleId: string): Promise<RecurringScheduleEntity | null>;
  findByName(projectId: string, name: string): Promise<RecurringScheduleEntity | null>;
  list(projectId: string): Promise<RecurringScheduleEntity[]>;
  setEnabled(scheduleId: string, enabled: boolean): Promise<RecurringScheduleEntity>;
  delete(scheduleId: string): Promise<void>;
  writeAuditLog(entry: AuditEntry): Promise<void>;
}
