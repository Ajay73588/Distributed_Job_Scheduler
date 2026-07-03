import { NotFoundError, TERMINAL_JOB_STATUSES } from "@job-scheduler/shared";
import type { BatchEntity, BatchRepository, BatchStatusSummary } from "./batches.types.js";

export class BatchService {
  constructor(private readonly repo: BatchRepository) {}

  async create(organizationId: string, projectId: string, name: string): Promise<BatchEntity> {
    return this.repo.create(organizationId, projectId, name);
  }

  async getStatus(organizationId: string, batchId: string): Promise<BatchStatusSummary> {
    const batch = await this.repo.findById(organizationId, batchId);
    if (!batch) throw new NotFoundError("BatchJob", batchId);

    const statusCounts = await this.repo.getJobStatusCounts(batchId);
    const totalJobs = Object.values(statusCounts).reduce((sum, count) => sum + (count ?? 0), 0);

    // Complete once every job that exists in the batch is in a terminal
    // status - an empty batch (no jobs submitted yet) is NOT complete.
    const nonTerminalCount = Object.entries(statusCounts)
      .filter(([status]) => !TERMINAL_JOB_STATUSES.includes(status as never))
      .reduce((sum, [, count]) => sum + (count ?? 0), 0);
    const isComplete = totalJobs > 0 && nonTerminalCount === 0;

    return { batch, totalJobs, statusCounts, isComplete };
  }
}
