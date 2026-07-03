import { randomUUID } from "node:crypto";
import type { QueueState } from "@job-scheduler/shared";
import type { AuditEntry } from "../../lib/audit.js";
import type { QueueEntity, QueueRepository } from "../../modules/queues/queues.types.js";

export class FakeQueueRepository implements QueueRepository {
  private queues = new Map<string, QueueEntity>();
  activeJobCounts = new Map<string, number>(); // queueId -> count, set directly by tests
  auditLog: AuditEntry[] = [];

  async create(
    organizationId: string,
    projectId: string,
    input: { name: string; priority: number; defaultRetryPolicyId: string | null },
  ): Promise<QueueEntity> {
    const now = new Date();
    const queue: QueueEntity = {
      id: randomUUID(),
      name: input.name,
      state: "ACTIVE",
      priority: input.priority,
      projectId,
      organizationId,
      defaultRetryPolicyId: input.defaultRetryPolicyId,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.queues.set(queue.id, queue);
    return queue;
  }

  async findById(projectId: string, queueId: string): Promise<QueueEntity | null> {
    const q = this.queues.get(queueId);
    return q && q.projectId === projectId && !q.deletedAt ? q : null;
  }

  async findByName(projectId: string, name: string): Promise<QueueEntity | null> {
    for (const q of this.queues.values()) {
      if (q.projectId === projectId && q.name === name && !q.deletedAt) return q;
    }
    return null;
  }

  async list(projectId: string): Promise<QueueEntity[]> {
    return [...this.queues.values()].filter((q) => q.projectId === projectId && !q.deletedAt);
  }

  async update(
    queueId: string,
    input: Partial<{ name: string; priority: number; defaultRetryPolicyId: string | null }>,
  ): Promise<QueueEntity> {
    const q = this.queues.get(queueId);
    if (!q) throw new Error("not found");
    const updated = { ...q, ...input, updatedAt: new Date() };
    this.queues.set(queueId, updated);
    return updated;
  }

  async setState(queueId: string, state: QueueState): Promise<QueueEntity> {
    const q = this.queues.get(queueId);
    if (!q) throw new Error("not found");
    const updated = { ...q, state };
    this.queues.set(queueId, updated);
    return updated;
  }

  async countActiveJobs(queueId: string): Promise<number> {
    return this.activeJobCounts.get(queueId) ?? 0;
  }

  async softDelete(queueId: string): Promise<void> {
    const q = this.queues.get(queueId);
    if (q) this.queues.set(queueId, { ...q, deletedAt: new Date() });
  }

  async writeAuditLog(entry: AuditEntry): Promise<void> {
    this.auditLog.push(entry);
  }
}
