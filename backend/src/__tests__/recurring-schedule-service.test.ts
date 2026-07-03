import { ConflictError, ValidationError } from "@job-scheduler/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { RecurringScheduleService } from "../modules/recurring-schedules/recurring-schedules.service.js";
import { FakeRecurringScheduleRepository } from "./fakes/fake-recurring-schedule-repository.js";

describe("RecurringScheduleService", () => {
  let repo: FakeRecurringScheduleRepository;
  let service: RecurringScheduleService;
  const actorId = "user-1";
  const organizationId = "org-1";
  const projectId = "project-1";

  beforeEach(() => {
    repo = new FakeRecurringScheduleRepository();
    service = new RecurringScheduleService(repo);
  });

  it("creates a schedule with a computed nextRunAt", async () => {
    const schedule = await service.create(actorId, organizationId, projectId, {
      name: "nightly-backup",
      cronExpression: "0 2 * * *",
      jobType: "backup_database",
      payloadTemplate: {},
      queueId: "queue-1",
    });
    expect(schedule.enabled).toBe(true);
    expect(schedule.nextRunAt).toBeInstanceOf(Date);
    expect(schedule.lastRunAt).toBeNull();
  });

  it("rejects an invalid cron expression before persisting anything", async () => {
    await expect(
      service.create(actorId, organizationId, projectId, {
        name: "bad-schedule",
        cronExpression: "not-a-cron-expression",
        jobType: "x",
        payloadTemplate: {},
        queueId: "queue-1",
      }),
    ).rejects.toThrow(ValidationError);

    expect(await repo.list(projectId)).toHaveLength(0);
  });

  it("rejects a duplicate schedule name within the same project", async () => {
    await service.create(actorId, organizationId, projectId, {
      name: "dup",
      cronExpression: "0 * * * *",
      jobType: "x",
      payloadTemplate: {},
      queueId: "queue-1",
    });
    await expect(
      service.create(actorId, organizationId, projectId, {
        name: "dup",
        cronExpression: "0 * * * *",
        jobType: "y",
        payloadTemplate: {},
        queueId: "queue-1",
      }),
    ).rejects.toThrow(ConflictError);
  });

  it("toggles enabled/disabled and logs each transition separately", async () => {
    const schedule = await service.create(actorId, organizationId, projectId, {
      name: "toggle-me",
      cronExpression: "0 * * * *",
      jobType: "x",
      payloadTemplate: {},
      queueId: "queue-1",
    });

    const disabled = await service.setEnabled(actorId, organizationId, projectId, schedule.id, false);
    expect(disabled.enabled).toBe(false);

    const reenabled = await service.setEnabled(actorId, organizationId, projectId, schedule.id, true);
    expect(reenabled.enabled).toBe(true);

    const actions = repo.auditLog.map((e) => e.action);
    expect(actions).toContain("recurring_schedule.disabled");
    expect(actions).toContain("recurring_schedule.enabled");
  });

  it("deletes a schedule", async () => {
    const schedule = await service.create(actorId, organizationId, projectId, {
      name: "to-delete",
      cronExpression: "0 * * * *",
      jobType: "x",
      payloadTemplate: {},
      queueId: "queue-1",
    });
    await service.delete(actorId, organizationId, projectId, schedule.id);
    expect(await repo.list(projectId)).toHaveLength(0);
  });
});
