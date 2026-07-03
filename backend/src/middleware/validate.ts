import { ValidationError } from "@job-scheduler/shared";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ZodTypeAny } from "zod";

/**
 * Validates { body, query, params } against `schema` and REPLACES those
 * request properties with the parsed (and thus type-coerced/defaulted)
 * values. Every route handler downstream can trust its input shape
 * without re-validating - validation happens exactly once, at the edge.
 */
export function validate(schema: ZodTypeAny): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse({ body: req.body, query: req.query, params: req.params });

    if (!result.success) {
      const details = result.error.issues.reduce<Record<string, string>>((acc, issue) => {
        acc[issue.path.join(".")] = issue.message;
        return acc;
      }, {});
      next(new ValidationError("Request validation failed", details));
      return;
    }

    const parsed = result.data as { body?: unknown; query?: unknown; params?: unknown };
    if (parsed.body !== undefined) req.body = parsed.body;
    if (parsed.query !== undefined) req.query = parsed.query as typeof req.query;
    if (parsed.params !== undefined) req.params = parsed.params as typeof req.params;
    next();
  };
}
