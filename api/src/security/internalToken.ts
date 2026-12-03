import { SignJWT, jwtVerify } from "jose";
import type { NextFunction, Request, Response } from "express";
import { logger } from "../logger.js";

export type ServiceName = "navigation" | "detection" | "safety";

const ISSUER = "dd-gateway";
const enc = new TextEncoder();

/**
 * Short-lived token the gateway attaches to calls to a microservice.
 * It is bound to one service (audience) and one user (subject), and expires after 60 seconds.
 */
export async function signInternalToken(secret: string, service: ServiceName, userId: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setAudience(service)
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("60s")
    .sign(enc.encode(secret));
}

export async function verifyInternalToken(secret: string, service: ServiceName, token: string) {
  const { payload } = await jwtVerify(token, enc.encode(secret), {
    issuer: ISSUER,
    audience: service,
    algorithms: ["HS256"],
    requiredClaims: ["sub", "exp"],
  });
  return { userId: String(payload.sub) };
}

export function requireInternal(secret: string, service: ServiceName) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const header = req.get("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return void res.status(401).json({ error: { code: "unauthorized", message: "Internal token required" } });
    try {
      const { userId } = await verifyInternalToken(secret, service, token);
      res.locals["userId"] = userId;
      next();
    } catch (err) {
      logger.warn({ service, reason: err instanceof Error ? err.name : "unknown" }, "internal token rejected");
      res.status(401).json({ error: { code: "unauthorized", message: "Internal token required" } });
    }
  };
}
