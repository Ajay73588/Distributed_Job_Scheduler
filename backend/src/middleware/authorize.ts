import { prisma } from "@job-scheduler/database";
import { ForbiddenError, roleAtLeast, type Role } from "@job-scheduler/shared";
import type { NextFunction, Request, Response } from "express";

export interface RequestMembership {
  organizationId: string;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      membership?: RequestMembership;
    }
  }
}

/**
 * Requires the authenticated user (see `authenticate`, applied earlier in
 * the chain) to hold at least `minRole` within the organization identified
 * by `:organizationId` in the route path.
 *
 * Deliberately queries `Membership` fresh on every request rather than
 * trusting anything cached in the access token - see the design note in
 * jwt.ts on why role is never embedded in the JWT. The extra indexed query
 * (`Membership_userId_organizationId_key`) is a well-justified cost for a
 * system whose whole premise is administrative control over production
 * infrastructure.
 */
export function requireRole(minRole: Role) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        // Programming error if this fires: requireRole was mounted without
        // `authenticate` running first. Fails closed rather than open.
        throw new ForbiddenError("Authentication is required before authorization can be checked");
      }

      const organizationId = req.params.organizationId;
      if (typeof organizationId !== "string" || organizationId.length === 0) {
        throw new ForbiddenError(
          "This route requires an :organizationId path parameter for authorization",
        );
      }

      const membership = await prisma.membership.findUnique({
        where: { userId_organizationId: { userId: req.user.id, organizationId } },
      });

      if (!membership || !roleAtLeast(membership.role, minRole)) {
        throw new ForbiddenError(
          `This action requires the '${minRole}' role or higher in this organization`,
        );
      }

      req.membership = { organizationId, role: membership.role };
      next();
    } catch (err) {
      next(err);
    }
  };
}
