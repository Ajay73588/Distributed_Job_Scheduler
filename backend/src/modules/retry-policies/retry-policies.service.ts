import { ConflictError, NotFoundError, ValidationError } from "@job-scheduler/shared";
import type { RetryPolicyEntity, RetryPolicyInput, RetryPolicyRepository } from "./retry-policies.types.js";

export class RetryPolicyService {
  constructor(private readonly repo: RetryPolicyRepository) {}

  async create(
    actorUserId: string,
    organizationId: string,
    projectId: string,
    input: RetryPolicyInput,
  ): Promise<RetryPolicyEntity> {
    this.assertDelayBoundsValid(input.baseDelayMs, input.maxDelayMs);

    const existing = await this.repo.findByName(projectId, input.name);
    if (existing) {
      throw new ConflictError(`A retry policy named "${input.name}" already exists in this project`);
    }

    const policy = await this.repo.create(projectId, input);
    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "retry_policy.created",
      targetType: "RetryPolicy",
      targetId: policy.id,
    });
    return policy;
  }

  async list(projectId: string): Promise<RetryPolicyEntity[]> {
    return this.repo.list(projectId);
  }

  async getById(projectId: string, policyId: string): Promise<RetryPolicyEntity> {
    const policy = await this.repo.findById(projectId, policyId);
    if (!policy) throw new NotFoundError("RetryPolicy", policyId);
    return policy;
  }

  async update(
    actorUserId: string,
    organizationId: string,
    projectId: string,
    policyId: string,
    input: Partial<RetryPolicyInput>,
  ): Promise<RetryPolicyEntity> {
    const current = await this.getById(projectId, policyId);

    this.assertDelayBoundsValid(
      input.baseDelayMs ?? current.baseDelayMs,
      input.maxDelayMs ?? current.maxDelayMs,
    );

    if (input.name && input.name !== current.name) {
      const existing = await this.repo.findByName(projectId, input.name);
      if (existing) {
        throw new ConflictError(`A retry policy named "${input.name}" already exists in this project`);
      }
    }

    const updated = await this.repo.update(policyId, input);
    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "retry_policy.updated",
      targetType: "RetryPolicy",
      targetId: policyId,
      metadata: input,
    });

    // NOTE: this deliberately does NOT touch any already-created Job -
    // see DATABASE_DESIGN.md Decision 2. Jobs snapshot policy values at
    // creation time, so editing a policy here only affects jobs created
    // from now on via queues that reference it as their default.
    return updated;
  }

  async delete(actorUserId: string, organizationId: string, projectId: string, policyId: string): Promise<void> {
    await this.getById(projectId, policyId);
    await this.repo.delete(policyId);
    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "retry_policy.deleted",
      targetType: "RetryPolicy",
      targetId: policyId,
    });
  }

  private assertDelayBoundsValid(baseDelayMs: number, maxDelayMs: number): void {
    if (baseDelayMs > maxDelayMs) {
      throw new ValidationError("baseDelayMs cannot be greater than maxDelayMs");
    }
  }
}
