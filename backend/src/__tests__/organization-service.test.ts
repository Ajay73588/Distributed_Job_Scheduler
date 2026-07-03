import { ConflictError, NotFoundError, ValidationError } from "@job-scheduler/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { OrganizationService } from "../modules/organizations/organizations.service.js";
import { FakeOrganizationRepository } from "./fakes/fake-organization-repository.js";

describe("OrganizationService", () => {
  let repo: FakeOrganizationRepository;
  let service: OrganizationService;
  const ownerId = "owner-1";

  beforeEach(() => {
    repo = new FakeOrganizationRepository();
    service = new OrganizationService(repo);
    repo.seedUser({ id: ownerId, email: "owner@example.com", fullName: "Owner" });
  });

  describe("create", () => {
    it("creates the organization AND makes the creator an ADMIN atomically", async () => {
      const { organization, membership } = await service.create(ownerId, {
        name: "Acme Inc",
        slug: "acme",
      });
      expect(organization.name).toBe("Acme Inc");
      expect(membership.role).toBe("ADMIN");
      expect(membership.userId).toBe(ownerId);
    });

    it("rejects a duplicate slug", async () => {
      await service.create(ownerId, { name: "Acme Inc", slug: "acme" });
      await expect(service.create(ownerId, { name: "Acme 2", slug: "acme" })).rejects.toThrow(
        ConflictError,
      );
    });

    it("writes an audit log entry", async () => {
      const { organization } = await service.create(ownerId, { name: "Acme Inc", slug: "acme" });
      expect(repo.auditLog).toContainEqual(
        expect.objectContaining({ action: "organization.created", organizationId: organization.id }),
      );
    });
  });

  describe("membership role changes - last admin guard", () => {
    it("allows demoting an admin when another admin remains", async () => {
      const { organization, membership: adminMembership } = await service.create(ownerId, {
        name: "Acme",
        slug: "acme",
      });
      repo.seedUser({ id: "second-admin", email: "second@example.com", fullName: "Second" });
      const secondMembership = await repo.addMember(organization.id, "second-admin", "ADMIN");

      const updated = await service.updateMemberRole(
        ownerId,
        organization.id,
        adminMembership.id,
        "OPERATOR",
      );
      expect(updated.role).toBe("OPERATOR");
      expect(secondMembership.role).toBe("ADMIN"); // untouched
    });

    it("BLOCKS demoting the last remaining admin", async () => {
      const { organization, membership } = await service.create(ownerId, { name: "Acme", slug: "acme" });

      await expect(
        service.updateMemberRole(ownerId, organization.id, membership.id, "OPERATOR"),
      ).rejects.toThrow(ValidationError);

      const stillMembers = await repo.listMembers(organization.id);
      expect(stillMembers[0]?.role).toBe("ADMIN");
    });

    it("BLOCKS removing the last remaining admin", async () => {
      const { organization, membership } = await service.create(ownerId, { name: "Acme", slug: "acme" });

      await expect(service.removeMember(ownerId, organization.id, membership.id)).rejects.toThrow(
        ValidationError,
      );

      expect(await repo.listMembers(organization.id)).toHaveLength(1);
    });

    it("allows removing a non-admin member freely", async () => {
      const { organization } = await service.create(ownerId, { name: "Acme", slug: "acme" });
      repo.seedUser({ id: "viewer-1", email: "viewer@example.com", fullName: "Viewer" });
      const viewerMembership = await repo.addMember(organization.id, "viewer-1", "VIEWER");

      await service.removeMember(ownerId, organization.id, viewerMembership.id);
      expect(await repo.listMembers(organization.id)).toHaveLength(1);
    });
  });

  describe("inviteMember", () => {
    it("adds an existing user as a member", async () => {
      const { organization } = await service.create(ownerId, { name: "Acme", slug: "acme" });
      repo.seedUser({ id: "invitee-1", email: "invitee@example.com", fullName: "Invitee" });

      const membership = await service.inviteMember(ownerId, organization.id, {
        email: "invitee@example.com",
        role: "OPERATOR",
      });
      expect(membership.role).toBe("OPERATOR");
      expect(membership.userId).toBe("invitee-1");
    });

    it("rejects inviting an email with no registered account", async () => {
      const { organization } = await service.create(ownerId, { name: "Acme", slug: "acme" });
      await expect(
        service.inviteMember(ownerId, organization.id, { email: "ghost@example.com", role: "VIEWER" }),
      ).rejects.toThrow(NotFoundError);
    });

    it("rejects inviting someone who is already a member", async () => {
      const { organization } = await service.create(ownerId, { name: "Acme", slug: "acme" });
      await expect(
        service.inviteMember(ownerId, organization.id, { email: "owner@example.com", role: "VIEWER" }),
      ).rejects.toThrow(ConflictError);
    });
  });
});
