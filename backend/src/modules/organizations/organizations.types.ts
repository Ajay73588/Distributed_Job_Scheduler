import type { Role } from "@job-scheduler/shared";

export interface OrganizationEntity {
  id: string;
  name: string;
  slug: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface MembershipEntity {
  id: string;
  userId: string;
  organizationId: string;
  role: Role;
  createdAt: Date;
  user: { id: string; email: string; fullName: string };
}

export interface AuditEntry {
  organizationId: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
}

/**
 * Same ports-and-adapters shape as AuthRepository (see modules/auth) -
 * applied consistently to every module rather than inventing a new
 * pattern per feature. OrganizationService is unit-testable with a fake,
 * no database required.
 */
export interface OrganizationRepository {
  /** Creates the Organization AND its first ADMIN Membership atomically - an org with zero admins is unmanageable. */
  createWithOwner(input: {
    name: string;
    slug: string;
    ownerUserId: string;
  }): Promise<{ organization: OrganizationEntity; membership: MembershipEntity }>;

  findById(id: string): Promise<OrganizationEntity | null>;
  findBySlug(slug: string): Promise<OrganizationEntity | null>;
  listForUser(userId: string): Promise<OrganizationEntity[]>;
  update(id: string, input: { name?: string; slug?: string }): Promise<OrganizationEntity>;
  softDelete(id: string): Promise<void>;

  listMembers(organizationId: string): Promise<MembershipEntity[]>;
  findMembershipByUser(organizationId: string, userId: string): Promise<MembershipEntity | null>;
  findMembershipById(organizationId: string, membershipId: string): Promise<MembershipEntity | null>;
  addMember(organizationId: string, userId: string, role: Role): Promise<MembershipEntity>;
  updateMemberRole(membershipId: string, role: Role): Promise<MembershipEntity>;
  removeMember(membershipId: string): Promise<void>;
  countAdmins(organizationId: string): Promise<number>;

  writeAuditLog(entry: AuditEntry): Promise<void>;

  /**
   * Deliberately narrow: invitations in this milestone only support
   * existing users (no email-invite-to-signup flow yet - see
   * PROJECT_OVERVIEW.md's "Future Enhancements" for where that would go).
   * Kept here rather than reusing AuthRepository to avoid the
   * organizations module depending on the auth module's port.
   */
  findUserIdByEmail(email: string): Promise<string | null>;
}
