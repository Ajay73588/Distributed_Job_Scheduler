import type { QueueState } from "@job-scheduler/shared";
import type { AuditEntry } from "../../lib/audit.js";

export interface QueueEntity {
  id: string;
  name: string;
  state: QueueState;
  priority: number;
  projectId: string;
  organizationId: string;
  defaultRetryPolicyId: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface QueueRepository {
  create(
    organizationId: string,
    projectId: string,
    input: { name: string; priority: number; defaultRetryPolicyId: string | null },
  ): Promise<QueueEntity>;
  findById(projectId: string, queueId: string): Promise<QueueEntity | null>;
  findByName(projectId: string, name: string): Promise<QueueEntity | null>;
  list(projectId: string): Promise<QueueEntity[]>;
  update(
    queueId: string,
    input: Partial<{ name: string; priority: number; defaultRetryPolicyId: string | null }>,
  ): Promise<QueueEntity>;
  setState(queueId: string, state: QueueState): Promise<QueueEntity>;
  /** Count of jobs in this queue that are NOT in a terminal state - used to block destructive deletes. */
  countActiveJobs(queueId: string): Promise<number>;
  softDelete(queueId: string): Promise<void>;
  writeAuditLog(entry: AuditEntry): Promise<void>;
}
