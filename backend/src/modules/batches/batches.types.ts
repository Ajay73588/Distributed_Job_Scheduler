import type { JobStatus } from "@job-scheduler/shared";

export interface BatchEntity {
  id: string;
  name: string;
  organizationId: string;
  projectId: string;
  createdAt: Date;
}

export interface BatchStatusSummary {
  batch: BatchEntity;
  totalJobs: number;
  statusCounts: Partial<Record<JobStatus, number>>;
  /** True once every job in the batch has reached a terminal status. */
  isComplete: boolean;
}

export interface BatchRepository {
  create(organizationId: string, projectId: string, name: string): Promise<BatchEntity>;
  findById(organizationId: string, batchId: string): Promise<BatchEntity | null>;
  getJobStatusCounts(batchId: string): Promise<Partial<Record<JobStatus, number>>>;
}
