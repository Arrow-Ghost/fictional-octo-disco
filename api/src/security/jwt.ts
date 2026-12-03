import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { logger } from "../logger.js";

export interface AuthContext {
  userId: string;
  email: string | null;
  role: string;
  aal: "aal1" | "aal2";
  sessionId: string | null;
  expiresAt: number;
}

declare module "express-serve-static-core" {
  interface Request {
    auth?: AuthContext;
    id?: string;
  }
}

export type TokenVerifier = (token: string) => Promise<AuthContext>;

export interface VerifierOptions {
  issuer: string;
  audience: string;
  /** Resolves the verification key (remote JWKS in production, a local set in tests). */
  getKey: JWTVerifyGetKey;
  /** Allow-list of signing algorithms. Never include "none". */
  algorithms: string[];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Builds a verifier that checks signature, issuer, audience and expiry, with the algorithm pinned.
 * A token that fails any check throws; callers must treat every throw as "not authenticated".
 */
export function createTokenVerifier(opts: VerifierOptions): TokenVerifier {
  return async (token) => {
    const { payload } = await jwtVerify(token, opts.getKey, {
      issuer: opts.issuer,
      audience: opts.audience,
      algorithms: opts.algorithms,
      clockTolerance: 5,
      requiredClaims: ["sub", "exp", "iss", "aud"],
    });

    const sub = payload.sub;
    if (typeof sub !== "string" || !UUID_RE.test(sub)) throw new errors.JWTClaimValidationFailed("bad sub", payload, "sub");
    if (payload["role"] !== "authenticated") throw new errors.JWTClaimValidationFailed("bad role", payload, "role");

    const aal = payload["aal"] === "aal2" ? "aal2" : "aal1";
    return {
      userId: sub.toLowerCase(),
      email: typeof payload["email"] === "string" ? payload["email"] : null,
      role: "authenticated",
      aal,
      sessionId: typeof payload["session_id"] === "string" ? payload["session_id"] : null,
      expiresAt: payload.exp ?? 0,
    };
  };
}

/** Production key resolver: Supabase publishes its public signing keys at the JWKS URL. */
export function createSupabaseKeyResolver(opts: { supabaseUrl: string; legacySecret?: string | undefined }) {
  const jwksUrl = new URL(`${opts.supabaseUrl.replace(/\/+$/, "")}/auth/v1/.well-known/jwks.json`);
  const remote = createRemoteJWKSet(jwksUrl, { cooldownDuration: 30_000, timeoutDuration: 5_000 });
  const secret = opts.legacySecret ? new TextEncoder().encode(opts.legacySecret) : null;

  const getKey: JWTVerifyGetKey = async (header, token) => {
    if (header.alg === "HS256") {
      if (!secret) throw new errors.JOSEAlgNotAllowed("HS256 is not enabled");
      return secret;
    }
    return remote(header, token);
  };
  const algorithms = secret ? ["ES256", "RS256", "HS256"] : ["ES256", "RS256"];
  return { getKey, algorithms };
}

const BEARER_RE = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*)$/;

export function unauthorized(res: Response, code = "unauthorized") {
  res
    .status(401)
    .set("WWW-Authenticate", 'Bearer realm="divyadrushti"')
    .json({ error: { code, message: "Authentication required" } });
}

export function requireAuth(verify: TokenVerifier): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const header = req.get("authorization");
    const match = header && header.length < 8192 ? BEARER_RE.exec(header) : null;
    if (!match?.[1]) return unauthorized(res);
    try {
      req.auth = await verify(match[1]);
      res.locals["accessToken"] = match[1];
      next();
    } catch (err) {
      // Log the reason, never the token. The client only ever sees a generic 401.
      logger.warn({ reqId: req.id, reason: err instanceof Error ? err.name : "unknown" }, "token rejected");
      unauthorized(res);
    }
  };
}
