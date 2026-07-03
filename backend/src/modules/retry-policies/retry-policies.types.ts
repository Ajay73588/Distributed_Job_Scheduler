import type { BackoffStrategy } from "@job-scheduler/shared";
import type { AuditEntry } from "../../lib/audit.js";

export interface RetryPolicyEntity {
  id: string;
  name: string;
  maxAttempts: number;
  backoffStrategy: BackoffStrategy;
  baseDelayMs: number;
  maxDelayMs: number;
  retryableErrors: string[];
  projectId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface RetryPolicyInput {
  name: string;
  maxAttempts: number;
  backoffStrategy: BackoffStrategy;
  baseDelayMs: number;
  maxDelayMs: number;
  retryableErrors: string[];
}

export interface RetryPolicyRepository {
  create(projectId: string, input: RetryPolicyInput): Promise<RetryPolicyEntity>;
  findById(projectId: string, policyId: string): Promise<RetryPolicyEntity | null>;
  findByName(projectId: string, name: string): Promise<RetryPolicyEntity | null>;
  list(projectId: string): Promise<RetryPolicyEntity[]>;
  update(policyId: string, input: Partial<RetryPolicyInput>): Promise<RetryPolicyEntity>;
  /** Hard delete is safe here: Queue.defaultRetryPolicyId is SetNull on delete, and Jobs snapshot their own values at creation (see DATABASE_DESIGN.md). */
  delete(policyId: string): Promise<void>;
  writeAuditLog(entry: AuditEntry): Promise<void>;
}
