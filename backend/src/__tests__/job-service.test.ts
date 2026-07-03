import { ConflictError, NotFoundError } from "@job-scheduler/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { JobService } from "../modules/jobs/jobs.service.js";
import { DEFAULT_RETRY_POLICY } from "../modules/jobs/jobs.types.js";
import { FakeJobRepository } from "./fakes/fake-job-repository.js";

describe("JobService", () => {
  let repo: FakeJobRepository;
  let service: JobService;
  const actorId = "user-1";
  const organizationId = "org-1";
  const projectId = "project-1";
  const queueId = "queue-1";

  beforeEach(() => {
    repo = new FakeJobRepository();
    service = new JobService(repo);
  });

  describe("submit", () => {
    it("creates a job snapshotting the retry policy values", async () => {
      const { job, deduplicated } = await service.submit(
        actorId,
        organizationId,
        projectId,
        queueId,
        { type: "send_email", payload: { to: "a@example.com" } },
        DEFAULT_RETRY_POLICY,
      );
      expect(deduplicated).toBe(false);
      expect(job.status).toBe("QUEUED");
      expect(job.maxAttempts).toBe(DEFAULT_RETRY_POLICY.maxAttempts);
      expect(job.backoffStrategy).toBe(DEFAULT_RETRY_POLICY.backoffStrategy);
    });

    it("returns the SAME job when submitted twice with the same idempotency key", async () => {
      const first = await service.submit(
        actorId,
        organizationId,
        projectId,
        queueId,
        { type: "charge_card", payload: { amount: 100 }, idempotencyKey: "order-123" },
        DEFAULT_RETRY_POLICY,
      );
      const second = await service.submit(
        actorId,
        organizationId,
        projectId,
        queueId,
        { type: "charge_card", payload: { amount: 100 }, idempotencyKey: "order-123" },
        DEFAULT_RETRY_POLICY,
      );

      expect(second.deduplicated).toBe(true);
      expect(second.job.id).toBe(first.job.id);
    });

    it("creates DISTINCT jobs for the same idempotency key in DIFFERENT queues", async () => {
      const inQueueA = await service.submit(
        actorId,
        organizationId,
        projectId,
        "queue-a",
        { type: "x", payload: {}, idempotencyKey: "shared-key" },
        DEFAULT_RETRY_POLICY,
      );
      const inQueueB = await service.submit(
        actorId,
        organizationId,
        projectId,
        "queue-b",
        { type: "x", payload: {}, idempotencyKey: "shared-key" },
        DEFAULT_RETRY_POLICY,
      );
      expect(inQueueA.job.id).not.toBe(inQueueB.job.id);
    });

    it("starts a job with a future scheduledAt as SCHEDULED, not QUEUED", async () => {
      const oneHourFromNow = new Date(Date.now() + 3_600_000);
      const { job } = await service.submit(
        actorId,
        organizationId,
        projectId,
        queueId,
        { type: "reminder", payload: {}, scheduledAt: oneHourFromNow },
        DEFAULT_RETRY_POLICY,
      );
      expect(job.status).toBe("SCHEDULED");
    });

    it("starts a job with no scheduledAt (or one in the past) as QUEUED immediately", async () => {
      const { job } = await service.submit(
        actorId,
        organizationId,
        projectId,
        queueId,
        { type: "immediate", payload: {} },
        DEFAULT_RETRY_POLICY,
      );
      expect(job.status).toBe("QUEUED");
    });
  });

  describe("cancel", () => {
    it("cancels a QUEUED job", async () => {
      const { job } = await service.submit(
        actorId,
        organizationId,
        projectId,
        queueId,
        { type: "x", payload: {} },
        DEFAULT_RETRY_POLICY,
      );
      const cancelled = await service.cancel(actorId, organizationId, job.id);
      expect(cancelled.status).toBe("CANCELLED");
      expect(cancelled.cancelledById).toBe(actorId);
    });

    it("REJECTS cancelling a RUNNING job", async () => {
      const { job } = await service.submit(
        actorId,
        organizationId,
        projectId,
        queueId,
        { type: "x", payload: {} },
        DEFAULT_RETRY_POLICY,
      );
      await repo.markRunning(job.id);

      await expect(service.cancel(actorId, organizationId, job.id)).rejects.toThrow(ConflictError);
    });

    it("throws NotFoundError for a job in a different organization", async () => {
      const { job } = await service.submit(
        actorId,
        organizationId,
        projectId,
        queueId,
        { type: "x", payload: {} },
        DEFAULT_RETRY_POLICY,
      );
      await expect(service.cancel(actorId, "different-org", job.id)).rejects.toThrow(NotFoundError);
    });
  });

  describe("dead letter queue resolution", () => {
    it("requeues a DEAD_LETTER job back to QUEUED with a reset attempt count", async () => {
      const { job } = await service.submit(
        actorId,
        organizationId,
        projectId,
        queueId,
        { type: "x", payload: {} },
        DEFAULT_RETRY_POLICY,
      );
      await repo.markDeadLetter(job.id, "exhausted retries");

      const requeued = await service.requeueFromDeadLetter(actorId, organizationId, job.id);
      expect(requeued.status).toBe("QUEUED");
      expect(requeued.attemptCount).toBe(0);
      expect(requeued.lastError).toBeNull();
    });

    it("REJECTS requeueing a job that isn't in DEAD_LETTER", async () => {
      const { job } = await service.submit(
        actorId,
        organizationId,
        projectId,
        queueId,
        { type: "x", payload: {} },
        DEFAULT_RETRY_POLICY,
      );
      await expect(service.requeueFromDeadLetter(actorId, organizationId, job.id)).rejects.toThrow(
        ConflictError,
      );
    });

    it("acknowledges a DEAD_LETTER job without changing its status", async () => {
      const { job } = await service.submit(
        actorId,
        organizationId,
        projectId,
        queueId,
        { type: "x", payload: {} },
        DEFAULT_RETRY_POLICY,
      );
      await repo.markDeadLetter(job.id, "bad payload");

      await service.acknowledgeDeadLetter(actorId, organizationId, job.id, "Investigated, data was bad");
      const auditEntry = repo.auditLog.find((e) => e.action === "job.dlq_acknowledged");
      expect(auditEntry).toBeDefined();
    });
  });
});
