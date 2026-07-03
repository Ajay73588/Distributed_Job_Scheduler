import { NotFoundError } from "@job-scheduler/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { BatchService } from "../modules/batches/batches.service.js";
import { FakeBatchRepository } from "./fakes/fake-batch-repository.js";

describe("BatchService", () => {
  let repo: FakeBatchRepository;
  let service: BatchService;
  const organizationId = "org-1";
  const projectId = "project-1";

  beforeEach(() => {
    repo = new FakeBatchRepository();
    service = new BatchService(repo);
  });

  it("creates a batch", async () => {
    const batch = await service.create(organizationId, projectId, "nightly-import");
    expect(batch.name).toBe("nightly-import");
  });

  it("reports isComplete=false for an empty batch (no jobs submitted yet)", async () => {
    const batch = await service.create(organizationId, projectId, "empty");
    const status = await service.getStatus(organizationId, batch.id);
    expect(status.totalJobs).toBe(0);
    expect(status.isComplete).toBe(false);
  });

  it("reports isComplete=false while any job is still non-terminal", async () => {
    const batch = await service.create(organizationId, projectId, "in-progress");
    repo.setCounts(batch.id, { COMPLETED: 3, RUNNING: 1, QUEUED: 2 });
    const status = await service.getStatus(organizationId, batch.id);
    expect(status.totalJobs).toBe(6);
    expect(status.isComplete).toBe(false);
  });

  it("reports isComplete=true once every job is terminal, mixing COMPLETED/DEAD_LETTER/CANCELLED", async () => {
    const batch = await service.create(organizationId, projectId, "done");
    repo.setCounts(batch.id, { COMPLETED: 5, DEAD_LETTER: 1, CANCELLED: 2 });
    const status = await service.getStatus(organizationId, batch.id);
    expect(status.totalJobs).toBe(8);
    expect(status.isComplete).toBe(true);
  });

  it("throws NotFoundError for a batch in a different organization", async () => {
    const batch = await service.create(organizationId, projectId, "x");
    await expect(service.getStatus("different-org", batch.id)).rejects.toThrow(NotFoundError);
  });
});
