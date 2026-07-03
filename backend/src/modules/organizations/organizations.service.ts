import { ConflictError, NotFoundError, ValidationError, type Role } from "@job-scheduler/shared";
import type {
  MembershipEntity,
  OrganizationEntity,
  OrganizationRepository,
} from "./organizations.types.js";

export class OrganizationService {
  constructor(private readonly repo: OrganizationRepository) {}

  async create(
    actorUserId: string,
    input: { name: string; slug: string },
  ): Promise<{ organization: OrganizationEntity; membership: MembershipEntity }> {
    const existing = await this.repo.findBySlug(input.slug);
    if (existing) {
      throw new ConflictError(`An organization with slug "${input.slug}" already exists`);
    }

    const result = await this.repo.createWithOwner({ ...input, ownerUserId: actorUserId });

    await this.repo.writeAuditLog({
      organizationId: result.organization.id,
      actorId: actorUserId,
      action: "organization.created",
      targetType: "Organization",
      targetId: result.organization.id,
    });

    return result;
  }

  async listForUser(userId: string): Promise<OrganizationEntity[]> {
    return this.repo.listForUser(userId);
  }

  async getById(organizationId: string): Promise<OrganizationEntity> {
    const org = await this.repo.findById(organizationId);
    if (!org) throw new NotFoundError("Organization", organizationId);
    return org;
  }

  async update(
    actorUserId: string,
    organizationId: string,
    input: { name?: string; slug?: string },
  ): Promise<OrganizationEntity> {
    if (input.slug) {
      const existing = await this.repo.findBySlug(input.slug);
      if (existing && existing.id !== organizationId) {
        throw new ConflictError(`An organization with slug "${input.slug}" already exists`);
      }
    }

    const updated = await this.repo.update(organizationId, input);

    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "organization.updated",
      targetType: "Organization",
      targetId: organizationId,
      metadata: input,
    });

    return updated;
  }

  async delete(actorUserId: string, organizationId: string): Promise<void> {
    await this.repo.softDelete(organizationId);
    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "organization.deleted",
      targetType: "Organization",
      targetId: organizationId,
    });
  }

  async listMembers(organizationId: string): Promise<MembershipEntity[]> {
    return this.repo.listMembers(organizationId);
  }

  async inviteMember(
    actorUserId: string,
    organizationId: string,
    input: { email: string; role: Role },
  ): Promise<MembershipEntity> {
    const userId = await this.repo.findUserIdByEmail(input.email);
    if (!userId) {
      throw new NotFoundError(
        "User",
        `No account exists for ${input.email} - they must register before being invited`,
      );
    }

    const existingMembership = await this.repo.findMembershipByUser(organizationId, userId);
    if (existingMembership) {
      throw new ConflictError(`${input.email} is already a member of this organization`);
    }

    const membership = await this.repo.addMember(organizationId, userId, input.role);

    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "member.added",
      targetType: "Membership",
      targetId: membership.id,
      metadata: { email: input.email, role: input.role },
    });

    return membership;
  }

  async updateMemberRole(
    actorUserId: string,
    organizationId: string,
    membershipId: string,
    role: Role,
  ): Promise<MembershipEntity> {
    const membership = await this.repo.findMembershipById(organizationId, membershipId);
    if (!membership) throw new NotFoundError("Membership", membershipId);

    // Guard: never allow the organization to end up with zero admins -
    // that's a permanently unmanageable tenant (nobody left who can invite
    // members, change settings, or even fix this mistake).
    if (membership.role === "ADMIN" && role !== "ADMIN") {
      const adminCount = await this.repo.countAdmins(organizationId);
      if (adminCount <= 1) {
        throw new ValidationError(
          "Cannot change this member's role - they are the organization's last remaining admin",
        );
      }
    }

    const updated = await this.repo.updateMemberRole(membershipId, role);

    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "member.role_changed",
      targetType: "Membership",
      targetId: membershipId,
      metadata: { previousRole: membership.role, newRole: role },
    });

    return updated;
  }

  async removeMember(actorUserId: string, organizationId: string, membershipId: string): Promise<void> {
    const membership = await this.repo.findMembershipById(organizationId, membershipId);
    if (!membership) throw new NotFoundError("Membership", membershipId);

    if (membership.role === "ADMIN") {
      const adminCount = await this.repo.countAdmins(organizationId);
      if (adminCount <= 1) {
        throw new ValidationError(
          "Cannot remove this member - they are the organization's last remaining admin",
        );
      }
    }

    await this.repo.removeMember(membershipId);

    await this.repo.writeAuditLog({
      organizationId,
      actorId: actorUserId,
      action: "member.removed",
      targetType: "Membership",
      targetId: membershipId,
      metadata: { removedUserId: membership.userId, role: membership.role },
    });
  }
}
