import { randomUUID } from "node:crypto";
import type { AuthRepository, AuthUser, StoredRefreshToken } from "../../modules/auth/auth.types.js";

/**
 * A fake, not a mock: real (if simplified) behavior backed by in-memory
 * Maps, rather than pre-programmed return values. This lets AuthService
 * tests exercise real control flow (e.g. "does refresh actually revoke
 * the old token") without spinning up Postgres.
 */
export class FakeAuthRepository implements AuthRepository {
  private usersById = new Map<string, AuthUser>();
  private usersByEmail = new Map<string, string>(); // email -> id
  private refreshTokens = new Map<string, StoredRefreshToken & { tokenHash: string }>();

  async findUserByEmail(email: string): Promise<AuthUser | null> {
    const id = this.usersByEmail.get(email);
    return id ? (this.usersById.get(id) ?? null) : null;
  }

  async findUserById(id: string): Promise<AuthUser | null> {
    return this.usersById.get(id) ?? null;
  }

  async createUser(input: { email: string; passwordHash: string; fullName: string }): Promise<AuthUser> {
    const user: AuthUser = { id: randomUUID(), ...input };
    this.usersById.set(user.id, user);
    this.usersByEmail.set(user.email, user.id);
    return user;
  }

  async storeRefreshToken(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<string> {
    const id = randomUUID();
    this.refreshTokens.set(input.tokenHash, {
      id,
      userId: input.userId,
      expiresAt: input.expiresAt,
      revokedAt: null,
      tokenHash: input.tokenHash,
    });
    return id;
  }

  async findActiveRefreshTokenByHash(tokenHash: string): Promise<StoredRefreshToken | null> {
    return this.refreshTokens.get(tokenHash) ?? null;
  }

  async revokeRefreshToken(id: string): Promise<void> {
    for (const token of this.refreshTokens.values()) {
      if (token.id === id) {
        token.revokedAt = new Date();
      }
    }
  }
}
