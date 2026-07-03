/**
 * AuthService depends on THESE narrow types, not on Prisma's generated
 * types directly. This is a deliberate ports-and-adapters boundary:
 *   - AuthService (business logic) is unit-testable with a fake in-memory
 *     repository, no database required.
 *   - PrismaAuthRepository (adapter, in this same folder) is the only
 *     file that ever imports @job-scheduler/database in this module.
 * If the ORM is ever swapped, only the adapter changes.
 */

export interface AuthUser {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
}

export interface StoredRefreshToken {
  id: string;
  userId: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface AuthRepository {
  findUserByEmail(email: string): Promise<AuthUser | null>;
  findUserById(id: string): Promise<AuthUser | null>;
  createUser(input: { email: string; passwordHash: string; fullName: string }): Promise<AuthUser>;
  storeRefreshToken(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<string>;
  findActiveRefreshTokenByHash(tokenHash: string): Promise<StoredRefreshToken | null>;
  revokeRefreshToken(id: string): Promise<void>;
}
