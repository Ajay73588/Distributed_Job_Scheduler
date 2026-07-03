import type { AuditEntry } from "../../lib/audit.js";

export interface ProjectEntity {
  id: string;
  name: string;
  slug: string;
  organizationId: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface ProjectRepository {
  create(organizationId: string, input: { name: string; slug: string }): Promise<ProjectEntity>;
  /** Scoped to organizationId for tenant isolation - a project ID alone is never trusted. */
  findById(organizationId: string, projectId: string): Promise<ProjectEntity | null>;
  findBySlug(organizationId: string, slug: string): Promise<ProjectEntity | null>;
  listByOrganization(organizationId: string): Promise<ProjectEntity[]>;
  update(projectId: string, input: { name?: string; slug?: string }): Promise<ProjectEntity>;
  softDelete(projectId: string): Promise<void>;
  writeAuditLog(entry: AuditEntry): Promise<void>;
}
