import type { NextFunction, Request, Response } from "express";
import { z } from "zod";

/**
 * Every value that reaches a route or a query is checked here first.
 * Schemas are strict: unknown keys are rejected, which blocks mass-assignment (e.g. { role: "admin" }).
 */

// Letters, numbers, spaces and . ' ’ - only. No angle brackets, semicolons, equals signs or slashes.
export const displayName = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .'’-]*$/u, "Use letters, numbers, spaces and . ' - only");

export const uuidParam = z.string().uuid();

export const patchMeSchema = z.object({ displayName }).strict();

export const auditEventSchema = z
  .object({
    action: z.enum(["login", "logout", "password_changed", "mfa_enabled", "mfa_disabled"]),
    method: z.enum(["password", "oauth", "mfa"]).optional(),
  })
  .strict();

export const auditQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(20) }).strict();

const coordinate = z
  .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
  .strict();

export const routeSchema = z.object({ from: coordinate, to: coordinate }).strict();

export const EMBEDDING_DIMENSIONS = 512;
export const embeddingSchema = z.array(z.number().min(-1000).max(1000)).length(EMBEDDING_DIMENSIONS);

export const faceCreateSchema = z.object({ label: displayName, embedding: embeddingSchema }).strict();
export const faceMatchSchema = z
  .object({ embedding: embeddingSchema, limit: z.number().int().min(1).max(10).default(5) })
  .strict();

type Source = "body" | "query" | "params";

/** Validates one part of the request. The parsed, typed value is placed on res.locals.parsed. */
export function validate<S extends z.ZodTypeAny>(schema: S, source: Source) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      return void res.status(400).json({
        error: {
          code: "invalid_request",
          message: "The request is not valid",
          // Paths and rule messages only. The submitted values are never echoed back.
          details: result.error.issues.slice(0, 10).map((i) => ({ path: i.path.join("."), message: i.message })),
        },
      });
    }
    res.locals["parsed"] = result.data;
    next();
  };
}

export function parsed<T>(res: Response): T {
  return res.locals["parsed"] as T;
}
