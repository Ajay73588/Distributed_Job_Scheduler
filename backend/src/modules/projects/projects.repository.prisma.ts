import { prisma } from "@job-scheduler/database";
import { recordAuditLog, type AuditEntry } from "../../lib/audit.js";
import type { ProjectEntity, ProjectRepository } from "./projects.types.js";

export class PrismaProjectRepository implements ProjectRepository {
  async create(organizationId: string, input: { name: string; slug: string }): Promise<ProjectEntity> {
    return prisma.project.create({ data: { ...input, organizationId } });
  }

  async findById(organizationId: string, projectId: string): Promise<ProjectEntity | null> {
    return prisma.project.findFirst({ where: { id: projectId, organizationId, deletedAt: null } });
  }

  async findBySlug(organizationId: string, slug: string): Promise<ProjectEntity | null> {
    return prisma.project.findFirst({ where: { organizationId, slug, deletedAt: null } });
  }

  async listByOrganization(organizationId: string): Promise<ProjectEntity[]> {
    return prisma.project.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: { name: "asc" },
    });
  }

  async update(projectId: string, input: { name?: string; slug?: string }): Promise<ProjectEntity> {
    return prisma.project.update({ where: { id: projectId }, data: input });
  }

  async softDelete(projectId: string): Promise<void> {
    await prisma.project.update({ where: { id: projectId }, data: { deletedAt: new Date() } });
  }

  async writeAuditLog(entry: AuditEntry): Promise<void> {
    await recordAuditLog(entry);
  }
}
