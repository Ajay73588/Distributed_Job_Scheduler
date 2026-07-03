import { randomUUID } from "node:crypto";
import type { Role } from "@job-scheduler/shared";
import type {
  AuditEntry,
  MembershipEntity,
  OrganizationEntity,
  OrganizationRepository,
} from "../../modules/organizations/organizations.types.js";

export interface SeedUser {
  id: string;
  email: string;
  fullName: string;
}

export class FakeOrganizationRepository implements OrganizationRepository {
  private organizations = new Map<string, OrganizationEntity>();
  private memberships = new Map<string, MembershipEntity>();
  private users = new Map<string, SeedUser>(); // id -> user
  private usersByEmail = new Map<string, string>(); // email -> id
  auditLog: AuditEntry[] = [];

  /** Test-only helper - seeds a user so inviteMember can find them by email. */
  seedUser(user: SeedUser): void {
    this.users.set(user.id, user);
    this.usersByEmail.set(user.email, user.id);
  }

  async createWithOwner(input: {
    name: string;
    slug: string;
    ownerUserId: string;
  }): Promise<{ organization: OrganizationEntity; membership: MembershipEntity }> {
    const now = new Date();
    const organization: OrganizationEntity = {
      id: randomUUID(),
      name: input.name,
      slug: input.slug,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.organizations.set(organization.id, organization);
    const membership = await this.addMember(organization.id, input.ownerUserId, "ADMIN");
    return { organization, membership };
  }

  async findById(id: string): Promise<OrganizationEntity | null> {
    const org = this.organizations.get(id);
    return org && !org.deletedAt ? org : null;
  }

  async findBySlug(slug: string): Promise<OrganizationEntity | null> {
    for (const org of this.organizations.values()) {
      if (org.slug === slug && !org.deletedAt) return org;
    }
    return null;
  }

  async listForUser(userId: string): Promise<OrganizationEntity[]> {
    const orgIds = new Set(
      [...this.memberships.values()].filter((m) => m.userId === userId).map((m) => m.organizationId),
    );
    return [...this.organizations.values()].filter((o) => orgIds.has(o.id) && !o.deletedAt);
  }

  async update(id: string, input: { name?: string; slug?: string }): Promise<OrganizationEntity> {
    const org = this.organizations.get(id);
    if (!org) throw new Error("not found");
    const updated = { ...org, ...input, updatedAt: new Date() };
    this.organizations.set(id, updated);
    return updated;
  }

  async softDelete(id: string): Promise<void> {
    const org = this.organizations.get(id);
    if (org) this.organizations.set(id, { ...org, deletedAt: new Date() });
  }

  async listMembers(organizationId: string): Promise<MembershipEntity[]> {
    return [...this.memberships.values()].filter((m) => m.organizationId === organizationId);
  }

  async findMembershipByUser(organizationId: string, userId: string): Promise<MembershipEntity | null> {
    return (
      [...this.memberships.values()].find(
        (m) => m.organizationId === organizationId && m.userId === userId,
      ) ?? null
    );
  }

  async findMembershipById(
    organizationId: string,
    membershipId: string,
  ): Promise<MembershipEntity | null> {
    const m = this.memberships.get(membershipId);
    return m && m.organizationId === organizationId ? m : null;
  }

  async addMember(organizationId: string, userId: string, role: Role): Promise<MembershipEntity> {
    const user = this.users.get(userId) ?? { id: userId, email: `${userId}@example.com`, fullName: userId };
    const membership: MembershipEntity = {
      id: randomUUID(),
      userId,
      organizationId,
      role,
      createdAt: new Date(),
      user,
    };
    this.memberships.set(membership.id, membership);
    return membership;
  }

  async updateMemberRole(membershipId: string, role: Role): Promise<MembershipEntity> {
    const m = this.memberships.get(membershipId);
    if (!m) throw new Error("not found");
    const updated = { ...m, role };
    this.memberships.set(membershipId, updated);
    return updated;
  }

  async removeMember(membershipId: string): Promise<void> {
    this.memberships.delete(membershipId);
  }

  async countAdmins(organizationId: string): Promise<number> {
    return [...this.memberships.values()].filter(
      (m) => m.organizationId === organizationId && m.role === "ADMIN",
    ).length;
  }

  async writeAuditLog(entry: AuditEntry): Promise<void> {
    this.auditLog.push(entry);
  }

  async findUserIdByEmail(email: string): Promise<string | null> {
    return this.usersByEmail.get(email) ?? null;
  }
}
