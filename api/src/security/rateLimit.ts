import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import type { Request, RequestHandler } from "express";

const tooMany = {
  error: { code: "rate_limited", message: "Too many requests. Please slow down and try again shortly." },
};

/** Per-IP limit applied to everything, before authentication, so floods cannot reach the verifier cheaply. */
export function ipLimiter(limit: number, windowMs = 15 * 60 * 1000): RequestHandler {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: tooMany,
  });
}

/** Per-user limit for expensive routes (image processing). Falls back to the IP when unauthenticated. */
export function userLimiter(limit: number, windowMs = 60 * 1000): RequestHandler {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: tooMany,
    keyGenerator: (req: Request) => req.auth?.userId ?? ipKeyGenerator(req.ip ?? "unknown"),
  });
}
