import { prisma } from "@job-scheduler/database";
import type { AuthRepository, AuthUser, StoredRefreshToken } from "./auth.types.js";

export class PrismaAuthRepository implements AuthRepository {
  async findUserByEmail(email: string): Promise<AuthUser | null> {
    return prisma.user.findUnique({ where: { email } });
  }

  async findUserById(id: string): Promise<AuthUser | null> {
    return prisma.user.findUnique({ where: { id } });
  }

  async createUser(input: {
    email: string;
    passwordHash: string;
    fullName: string;
  }): Promise<AuthUser> {
    return prisma.user.create({ data: input });
  }

  async storeRefreshToken(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<string> {
    const created = await prisma.refreshToken.create({ data: input });
    return created.id;
  }

  async findActiveRefreshTokenByHash(tokenHash: string): Promise<StoredRefreshToken | null> {
    return prisma.refreshToken.findUnique({ where: { tokenHash } });
  }

  async revokeRefreshToken(id: string): Promise<void> {
    await prisma.refreshToken.update({ where: { id }, data: { revokedAt: new Date() } });
  }
}
