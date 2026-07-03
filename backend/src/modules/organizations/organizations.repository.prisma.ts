import { prisma } from "@job-scheduler/database";
import type { Role } from "@job-scheduler/shared";
import type {
  AuditEntry,
  MembershipEntity,
  OrganizationEntity,
  OrganizationRepository,
} from "./organizations.types.js";

const membershipInclude = {
  user: { select: { id: true, email: true, fullName: true } },
} as const;

export class PrismaOrganizationRepository implements OrganizationRepository {
  async createWithOwner(input: {
    name: string;
    slug: string;
    ownerUserId: string;
  }): Promise<{ organization: OrganizationEntity; membership: MembershipEntity }> {
    // Single transaction: an Organization must never exist without at
    // least one ADMIN Membership. If the membership write fails, the
    // organization creation rolls back too.
    return prisma.$transaction(async (tx) => {
      const organization = await tx.organization.create({
        data: { name: input.name, slug: input.slug },
      });
      const membership = await tx.membership.create({
        data: { userId: input.ownerUserId, organizationId: organization.id, role: "ADMIN" },
        include: membershipInclude,
      });
      return { organization, membership };
    });
  }

  async findById(id: string): Promise<OrganizationEntity | null> {
    return prisma.organization.findFirst({ where: { id, deletedAt: null } });
  }

  async findBySlug(slug: string): Promise<OrganizationEntity | null> {
    return prisma.organization.findFirst({ where: { slug, deletedAt: null } });
  }

  async listForUser(userId: string): Promise<OrganizationEntity[]> {
    return prisma.organization.findMany({
      where: { deletedAt: null, memberships: { some: { userId } } },
      orderBy: { name: "asc" },
    });
  }

  async update(id: string, input: { name?: string; slug?: string }): Promise<OrganizationEntity> {
    return prisma.organization.update({ where: { id }, data: input });
  }

  async softDelete(id: string): Promise<void> {
    await prisma.organization.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  async listMembers(organizationId: string): Promise<MembershipEntity[]> {
    return prisma.membership.findMany({
      where: { organizationId },
      include: membershipInclude,
      orderBy: { createdAt: "asc" },
    });
  }

  async findMembershipByUser(organizationId: string, userId: string): Promise<MembershipEntity | null> {
    return prisma.membership.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
      include: membershipInclude,
    });
  }

  async findMembershipById(
    organizationId: string,
    membershipId: string,
  ): Promise<MembershipEntity | null> {
    return prisma.membership.findFirst({
      where: { id: membershipId, organizationId },
      include: membershipInclude,
    });
  }

  async addMember(organizationId: string, userId: string, role: Role): Promise<MembershipEntity> {
    return prisma.membership.create({
      data: { organizationId, userId, role },
      include: membershipInclude,
    });
  }

  async updateMemberRole(membershipId: string, role: Role): Promise<MembershipEntity> {
    return prisma.membership.update({
      where: { id: membershipId },
      data: { role },
      include: membershipInclude,
    });
  }

  async removeMember(membershipId: string): Promise<void> {
    await prisma.membership.delete({ where: { id: membershipId } });
  }

  async countAdmins(organizationId: string): Promise<number> {
    return prisma.membership.count({ where: { organizationId, role: "ADMIN" } });
  }

  async writeAuditLog(entry: AuditEntry): Promise<void> {
    await prisma.auditLog.create({
      data: {
        organizationId: entry.organizationId,
        actorId: entry.actorId,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        metadata: entry.metadata,
      },
    });
  }

  async findUserIdByEmail(email: string): Promise<string | null> {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    return user?.id ?? null;
  }
}
