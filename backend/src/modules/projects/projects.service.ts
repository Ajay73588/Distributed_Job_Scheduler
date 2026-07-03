import { ConflictError, NotFoundError } from "@job-scheduler/shared";
import type { ProjectEntity, ProjectRepository } from "./projects.types.js";

export class ProjectService {
  constructor(private readonly repo: ProjectRepository) {}

  async create(
    actorUserId: string,
    organizationId: string,
    input: { name: string; slug: string },
  ): Promise<ProjectEntity> {
    const existing = await this.repo.findBySlug(organizationId, input.slug);
    if (existing) {
      throw new ConflictError(`A project with slug "${input.slug}" already exists in this organization`);
    }

    const project = await this.repo.create(organizationId, input);

    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "project.created",
      targetType: "Project",
      targetId: project.id,
    });

    return project;
  }

  async list(organizationId: string): Promise<ProjectEntity[]> {
    return this.repo.listByOrganization(organizationId);
  }

  async getById(organizationId: string, projectId: string): Promise<ProjectEntity> {
    const project = await this.repo.findById(organizationId, projectId);
    if (!project) throw new NotFoundError("Project", projectId);
    return project;
  }

  async update(
    actorUserId: string,
    organizationId: string,
    projectId: string,
    input: { name?: string; slug?: string },
  ): Promise<ProjectEntity> {
    // Ensures the project actually belongs to this organization before any
    // mutation - defense-in-depth beyond just the route's requireRole check.
    await this.getById(organizationId, projectId);

    if (input.slug) {
      const existing = await this.repo.findBySlug(organizationId, input.slug);
      if (existing && existing.id !== projectId) {
        throw new ConflictError(`A project with slug "${input.slug}" already exists in this organization`);
      }
    }

    const updated = await this.repo.update(projectId, input);

    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "project.updated",
      targetType: "Project",
      targetId: projectId,
      metadata: input,
    });

    return updated;
  }

  async delete(actorUserId: string, organizationId: string, projectId: string): Promise<void> {
    await this.getById(organizationId, projectId);
    await this.repo.softDelete(projectId);

    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "project.deleted",
      targetType: "Project",
      targetId: projectId,
    });
  }
}
