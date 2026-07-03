import { ConflictError, ValidationError } from "@job-scheduler/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { QueueService } from "../modules/queues/queues.service.js";
import { FakeQueueRepository } from "./fakes/fake-queue-repository.js";

describe("QueueService", () => {
  let repo: FakeQueueRepository;
  let service: QueueService;
  const actorId = "user-1";
  const organizationId = "org-1";
  const projectId = "project-1";

  beforeEach(() => {
    repo = new FakeQueueRepository();
    service = new QueueService(repo);
  });

  it("creates a queue defaulting priority to 0 and no default retry policy", async () => {
    const queue = await service.create(actorId, organizationId, projectId, { name: "emails" });
    expect(queue.priority).toBe(0);
    expect(queue.defaultRetryPolicyId).toBeNull();
    expect(queue.state).toBe("ACTIVE");
  });

  it("rejects a duplicate queue name within the same project", async () => {
    await service.create(actorId, organizationId, projectId, { name: "emails" });
    await expect(service.create(actorId, organizationId, projectId, { name: "emails" })).rejects.toThrow(
      ConflictError,
    );
  });

  describe("pause / resume", () => {
    it("transitions ACTIVE -> PAUSED -> ACTIVE", async () => {
      const queue = await service.create(actorId, organizationId, projectId, { name: "emails" });
      const paused = await service.pause(actorId, organizationId, projectId, queue.id);
      expect(paused.state).toBe("PAUSED");

      const resumed = await service.resume(actorId, organizationId, projectId, queue.id);
      expect(resumed.state).toBe("ACTIVE");
    });

    it("logs an audit entry for pause and resume separately", async () => {
      const queue = await service.create(actorId, organizationId, projectId, { name: "emails" });
      await service.pause(actorId, organizationId, projectId, queue.id);
      await service.resume(actorId, organizationId, projectId, queue.id);

      const actions = repo.auditLog.map((e) => e.action);
      expect(actions).toContain("queue.paused");
      expect(actions).toContain("queue.resumed");
    });
  });

  describe("delete", () => {
    it("allows deleting a queue with zero active jobs", async () => {
      const queue = await service.create(actorId, organizationId, projectId, { name: "emails" });
      await expect(service.delete(actorId, organizationId, projectId, queue.id)).resolves.toBeUndefined();
    });

    it("BLOCKS deleting a queue with active (non-terminal) jobs", async () => {
      const queue = await service.create(actorId, organizationId, projectId, { name: "emails" });
      repo.activeJobCounts.set(queue.id, 3);

      await expect(service.delete(actorId, organizationId, projectId, queue.id)).rejects.toThrow(
        ValidationError,
      );
    });

    it("includes the active job count in the error message for operator clarity", async () => {
      const queue = await service.create(actorId, organizationId, projectId, { name: "emails" });
      repo.activeJobCounts.set(queue.id, 7);

      await expect(service.delete(actorId, organizationId, projectId, queue.id)).rejects.toThrow(/7/);
    });
  });
});
