import { randomUUID } from "node:crypto";
import type { JobStatus } from "@job-scheduler/shared";
import type { BatchEntity, BatchRepository } from "../../modules/batches/batches.types.js";

export class FakeBatchRepository implements BatchRepository {
  private batches = new Map<string, BatchEntity>();
  private counts = new Map<string, Partial<Record<JobStatus, number>>>();

  async create(organizationId: string, projectId: string, name: string): Promise<BatchEntity> {
    const batch: BatchEntity = { id: randomUUID(), name, organizationId, projectId, createdAt: new Date() };
    this.batches.set(batch.id, batch);
    return batch;
  }

  async findById(organizationId: string, batchId: string): Promise<BatchEntity | null> {
    const b = this.batches.get(batchId);
    return b && b.organizationId === organizationId ? b : null;
  }

  async getJobStatusCounts(batchId: string): Promise<Partial<Record<JobStatus, number>>> {
    return this.counts.get(batchId) ?? {};
  }

  /** Test-only helper. */
  setCounts(batchId: string, counts: Partial<Record<JobStatus, number>>): void {
    this.counts.set(batchId, counts);
  }
}
