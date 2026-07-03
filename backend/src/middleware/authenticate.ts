import { UnauthorizedError } from "@job-scheduler/shared";
import type { NextFunction, Request, Response } from "express";
import { verifyAccessToken } from "../modules/auth/jwt.js";

export interface AuthenticatedUser {
  id: string;
  email: string;
}

// Augment Express's Request type globally so `req.user` is typed everywhere
// without every handler needing to re-declare it.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- required by Express's own type augmentation pattern
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

/**
 * Requires a valid `Authorization: Bearer <token>` header. On success,
 * attaches `req.user`. This middleware only establishes IDENTITY - it does
 * NOT check organization membership or role; that's `requireRole`'s job,
 * applied per-route on top of this one (separation of authentication from
 * authorization, matching the overview's distinct Security Considerations
 * entries for the two).
 */
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const header = req.header("authorization");

  if (!header?.startsWith("Bearer ")) {
    next(new UnauthorizedError("Missing or malformed Authorization header"));
    return;
  }

  const token = header.slice("Bearer ".length);

  try {
    const payload = verifyAccessToken(token);
    req.user = { id: payload.sub, email: payload.email };
    next();
  } catch {
    next(new UnauthorizedError("Invalid or expired access token"));
  }
}
