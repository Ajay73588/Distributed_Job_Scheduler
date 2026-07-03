import type { NextFunction, Request, RequestHandler, Response } from "express";

/**
 * Express 4's routing does NOT catch rejected promises from async handlers
 * - an unhandled rejection inside `async (req, res) => { throw ... }` would
 * otherwise crash the process or hang the request. Every async route
 * handler in this codebase MUST be wrapped with this function so its
 * errors reach `errorHandler` via `next(err)`.
 */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}
