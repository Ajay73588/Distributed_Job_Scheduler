import { toAppError } from "@job-scheduler/shared";
import type { NextFunction, Request, Response } from "express";
import { logger } from "../lib/logger.js";

/**
 * The ONLY place in the backend that shapes an error HTTP response.
 * Route handlers and services just `throw` - this middleware (registered
 * last, per Express convention: 4-arg signature) does the translation.
 * Must be registered AFTER every route in app.ts.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express requires all 4 params to recognize this as an error handler
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const appError = toAppError(err);

  if (appError.httpStatus >= 500) {
    logger.error({ err: appError, path: req.path, method: req.method }, "Unhandled server error");
  } else {
    logger.warn({ code: appError.code, path: req.path, method: req.method }, appError.message);
  }

  res.status(appError.httpStatus).json({ error: appError.toJSON() });
}

/** Catches requests to routes that don't exist at all. Registered right before errorHandler. */
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    error: { code: "NOT_FOUND", message: `No route matches ${req.method} ${req.path}` },
  });
}
