import { ConflictError, NotFoundError, ValidationError } from "@job-scheduler/shared";
import type { QueueEntity, QueueRepository } from "./queues.types.js";

export class QueueService {
  constructor(private readonly repo: QueueRepository) {}

  async create(
    actorUserId: string,
    organizationId: string,
    projectId: string,
    input: { name: string; priority?: number; defaultRetryPolicyId?: string | null },
  ): Promise<QueueEntity> {
    const existing = await this.repo.findByName(projectId, input.name);
    if (existing) {
      throw new ConflictError(`A queue named "${input.name}" already exists in this project`);
    }

    const queue = await this.repo.create(organizationId, projectId, {
      name: input.name,
      priority: input.priority ?? 0,
      defaultRetryPolicyId: input.defaultRetryPolicyId ?? null,
    });

    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "queue.created",
      targetType: "Queue",
      targetId: queue.id,
    });

    return queue;
  }

  async list(projectId: string): Promise<QueueEntity[]> {
    return this.repo.list(projectId);
  }

  async getById(projectId: string, queueId: string): Promise<QueueEntity> {
    const queue = await this.repo.findById(projectId, queueId);
    if (!queue) throw new NotFoundError("Queue", queueId);
    return queue;
  }

  async update(
    actorUserId: string,
    organizationId: string,
    projectId: string,
    queueId: string,
    input: Partial<{ name: string; priority: number; defaultRetryPolicyId: string | null }>,
  ): Promise<QueueEntity> {
    await this.getById(projectId, queueId);

    if (input.name) {
      const existing = await this.repo.findByName(projectId, input.name);
      if (existing && existing.id !== queueId) {
        throw new ConflictError(`A queue named "${input.name}" already exists in this project`);
      }
    }

    const updated = await this.repo.update(queueId, input);
    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "queue.updated",
      targetType: "Queue",
      targetId: queueId,
      metadata: input,
    });
    return updated;
  }

  /** Pausing/resuming is the operational lever for incident response (overview: "Pause/Resume Queues"). */
  async pause(
    actorUserId: string,
    organizationId: string,
    projectId: string,
    queueId: string,
  ): Promise<QueueEntity> {
    await this.getById(projectId, queueId);
    const queue = await this.repo.setState(queueId, "PAUSED");
    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "queue.paused",
      targetType: "Queue",
      targetId: queueId,
    });
    return queue;
  }

  async resume(
    actorUserId: string,
    organizationId: string,
    projectId: string,
    queueId: string,
  ): Promise<QueueEntity> {
    await this.getById(projectId, queueId);
    const queue = await this.repo.setState(queueId, "ACTIVE");
    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "queue.resumed",
      targetType: "Queue",
      targetId: queueId,
    });
    return queue;
  }

  async delete(
    actorUserId: string,
    organizationId: string,
    projectId: string,
    queueId: string,
  ): Promise<void> {
    await this.getById(projectId, queueId);

    // Mirrors the DB's Job->Queue Restrict rule at the application layer,
    // with an actionable message instead of a raw FK-violation 500 - see
    // DATABASE_DESIGN.md's explanation of why that relation is Restrict.
    const activeJobCount = await this.repo.countActiveJobs(queueId);
    if (activeJobCount > 0) {
      throw new ValidationError(
        `Cannot delete this queue - it has ${activeJobCount} job(s) that are not yet in a terminal state. Cancel or wait for them to finish first.`,
      );
    }

    await this.repo.softDelete(queueId);
    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "queue.deleted",
      targetType: "Queue",
      targetId: queueId,
    });
  }
}
