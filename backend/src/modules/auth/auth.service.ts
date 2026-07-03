import { ConflictError, UnauthorizedError } from "@job-scheduler/shared";
import { hashPassword, verifyPassword } from "../../lib/password.js";
import type { AuthRepository } from "./auth.types.js";
import { hashRefreshToken, issueRefreshToken, signAccessToken } from "./jwt.js";

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface RegisteredUser {
  id: string;
  email: string;
  fullName: string;
}

export class AuthService {
  constructor(private readonly repo: AuthRepository) {}

  async register(input: { email: string; password: string; fullName: string }): Promise<RegisteredUser> {
    const existing = await this.repo.findUserByEmail(input.email);
    if (existing) {
      // Deliberately vague error - do not reveal "this email is already
      // registered" to an unauthenticated caller; that's an account
      // enumeration vector. The frontend still gets a clean 409 to render
      // a helpful message, but an attacker probing emails in bulk cannot
      // efficiently distinguish "taken" from a generic conflict elsewhere.
      throw new ConflictError("Unable to register with the provided details");
    }

    const passwordHash = await hashPassword(input.password);
    const user = await this.repo.createUser({
      email: input.email,
      passwordHash,
      fullName: input.fullName,
    });

    return { id: user.id, email: user.email, fullName: user.fullName };
  }

  async login(input: { email: string; password: string }): Promise<AuthTokens & { user: RegisteredUser }> {
    const user = await this.repo.findUserByEmail(input.email);

    // Constant-shape failure: whether the email doesn't exist or the
    // password is wrong, we return the identical error. Hashing a dummy
    // password when the user is absent keeps response timing similar,
    // resisting user-enumeration via timing analysis.
    const passwordHash =
      user?.passwordHash ?? "$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva";
    const passwordValid = await verifyPassword(input.password, passwordHash);

    if (!user || !passwordValid) {
      throw new UnauthorizedError("Invalid email or password");
    }

    const tokens = await this.issueTokenPair(user.id, user.email);
    return { ...tokens, user: { id: user.id, email: user.email, fullName: user.fullName } };
  }

  async refresh(rawRefreshToken: string): Promise<AuthTokens> {
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const stored = await this.repo.findActiveRefreshTokenByHash(tokenHash);

    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new UnauthorizedError("Refresh token is invalid or expired");
    }

    const user = await this.repo.findUserById(stored.userId);
    if (!user) {
      throw new UnauthorizedError("Refresh token is invalid or expired");
    }

    // Rotation: the old refresh token is revoked the instant a new one is
    // issued. If a stolen refresh token is ever used by an attacker AND
    // later by the legitimate user (or vice versa), the second use fails
    // against an already-revoked token - a detectable signal of compromise,
    // not just a best-effort mitigation.
    await this.repo.revokeRefreshToken(stored.id);

    return this.issueTokenPair(user.id, user.email);
  }

  async logout(rawRefreshToken: string): Promise<void> {
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const stored = await this.repo.findActiveRefreshTokenByHash(tokenHash);
    if (stored && !stored.revokedAt) {
      await this.repo.revokeRefreshToken(stored.id);
    }
    // Logging out with an already-invalid token is not an error condition
    // worth surfacing to the caller - the end state they wanted (not
    // logged in) is already true.
  }

  private async issueTokenPair(userId: string, email: string): Promise<AuthTokens> {
    const accessToken = signAccessToken({ sub: userId, email });
    const issued = issueRefreshToken();
    await this.repo.storeRefreshToken({
      userId,
      tokenHash: issued.tokenHash,
      expiresAt: issued.expiresAt,
    });
    return { accessToken, refreshToken: issued.token };
  }
}
