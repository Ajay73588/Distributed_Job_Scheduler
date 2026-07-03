import { UnauthorizedError } from "@job-scheduler/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { AuthService } from "../modules/auth/auth.service.js";
import { verifyAccessToken } from "../modules/auth/jwt.js";
import { FakeAuthRepository } from "./fakes/fake-auth-repository.js";

describe("AuthService", () => {
  let repo: FakeAuthRepository;
  let service: AuthService;

  beforeEach(() => {
    repo = new FakeAuthRepository();
    service = new AuthService(repo);
  });

  describe("register", () => {
    it("creates a user and never returns the password or its hash", async () => {
      const user = await service.register({
        email: "a@example.com",
        password: "hunter2hunter2",
        fullName: "Ada Lovelace",
      });
      expect(user.email).toBe("a@example.com");
      expect(user.fullName).toBe("Ada Lovelace");
      expect(user).not.toHaveProperty("password");
      expect(user).not.toHaveProperty("passwordHash");
    });

    it("rejects a duplicate email with a generic ConflictError", async () => {
      await service.register({ email: "dup@example.com", password: "pw1pw1pw1", fullName: "One" });
      await expect(
        service.register({ email: "dup@example.com", password: "pw2pw2pw2", fullName: "Two" }),
      ).rejects.toThrow(/Unable to register/);
    });
  });

  describe("login", () => {
    beforeEach(async () => {
      await service.register({ email: "user@example.com", password: "correct-password", fullName: "User" });
    });

    it("issues a valid access token and a refresh token for correct credentials", async () => {
      const result = await service.login({ email: "user@example.com", password: "correct-password" });
      expect(result.accessToken).toBeTruthy();
      expect(result.refreshToken).toBeTruthy();
      expect(verifyAccessToken(result.accessToken).email).toBe("user@example.com");
    });

    it("rejects an incorrect password", async () => {
      await expect(
        service.login({ email: "user@example.com", password: "wrong-password" }),
      ).rejects.toThrow(UnauthorizedError);
    });

    it("rejects a non-existent email with the SAME error as a wrong password (no user enumeration)", async () => {
      await expect(
        service.login({ email: "nobody@example.com", password: "irrelevant123" }),
      ).rejects.toThrow("Invalid email or password");
      await expect(
        service.login({ email: "user@example.com", password: "wrong-password" }),
      ).rejects.toThrow("Invalid email or password");
    });
  });

  describe("refresh", () => {
    it("issues a new token pair for a valid refresh token", async () => {
      await service.register({ email: "r@example.com", password: "password123", fullName: "R" });
      const { refreshToken } = await service.login({ email: "r@example.com", password: "password123" });

      const rotated = await service.refresh(refreshToken);
      expect(rotated.accessToken).toBeTruthy();
      expect(rotated.refreshToken).not.toBe(refreshToken);
    });

    it("REVOKES the old refresh token on rotation - reusing it fails", async () => {
      await service.register({ email: "rot@example.com", password: "password123", fullName: "R" });
      const { refreshToken } = await service.login({ email: "rot@example.com", password: "password123" });

      await service.refresh(refreshToken); // first use: succeeds, rotates
      await expect(service.refresh(refreshToken)).rejects.toThrow(UnauthorizedError); // second use: must fail
    });

    it("rejects an unknown refresh token", async () => {
      await expect(service.refresh("totally-made-up-token")).rejects.toThrow(UnauthorizedError);
    });
  });

  describe("logout", () => {
    it("revokes the refresh token so it can no longer be used", async () => {
      await service.register({ email: "lo@example.com", password: "password123", fullName: "L" });
      const { refreshToken } = await service.login({ email: "lo@example.com", password: "password123" });

      await service.logout(refreshToken);
      await expect(service.refresh(refreshToken)).rejects.toThrow(UnauthorizedError);
    });

    it("does not throw when logging out with an already-invalid token", async () => {
      await expect(service.logout("never-existed")).resolves.toBeUndefined();
    });
  });
});
