import { prisma } from "@job-scheduler/database";
import type { JobStatus } from "@job-scheduler/shared";
import type { BatchEntity, BatchRepository } from "./batches.types.js";

export class PrismaBatchRepository implements BatchRepository {
  async create(organizationId: string, projectId: string, name: string): Promise<BatchEntity> {
    return prisma.batchJob.create({ data: { name, organizationId, projectId } });
  }

  async findById(organizationId: string, batchId: string): Promise<BatchEntity | null> {
    return prisma.batchJob.findFirst({ where: { id: batchId, organizationId } });
  }

  async getJobStatusCounts(batchId: string): Promise<Partial<Record<JobStatus, number>>> {
    const grouped = await prisma.job.groupBy({ by: ["status"], where: { batchId }, _count: true });
    const counts: Partial<Record<JobStatus, number>> = {};
    for (const row of grouped as Array<{ status: JobStatus; _count: number }>) {
      counts[row.status] = row._count;
    }
    return counts;
  }
}
