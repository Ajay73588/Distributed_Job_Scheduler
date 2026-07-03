import { prisma } from "@job-scheduler/database";
import { recordAuditLog, type AuditEntry } from "../../lib/audit.js";
import type {
  RetryPolicyEntity,
  RetryPolicyInput,
  RetryPolicyRepository,
} from "./retry-policies.types.js";

export class PrismaRetryPolicyRepository implements RetryPolicyRepository {
  async create(projectId: string, input: RetryPolicyInput): Promise<RetryPolicyEntity> {
    return prisma.retryPolicy.create({ data: { ...input, projectId } });
  }

  async findById(projectId: string, policyId: string): Promise<RetryPolicyEntity | null> {
    return prisma.retryPolicy.findFirst({ where: { id: policyId, projectId } });
  }

  async findByName(projectId: string, name: string): Promise<RetryPolicyEntity | null> {
    return prisma.retryPolicy.findFirst({ where: { projectId, name } });
  }

  async list(projectId: string): Promise<RetryPolicyEntity[]> {
    return prisma.retryPolicy.findMany({ where: { projectId }, orderBy: { name: "asc" } });
  }

  async update(policyId: string, input: Partial<RetryPolicyInput>): Promise<RetryPolicyEntity> {
    return prisma.retryPolicy.update({ where: { id: policyId }, data: input });
  }

  async delete(policyId: string): Promise<void> {
    await prisma.retryPolicy.delete({ where: { id: policyId } });
  }

  async writeAuditLog(entry: AuditEntry): Promise<void> {
    await recordAuditLog(entry);
  }
}
