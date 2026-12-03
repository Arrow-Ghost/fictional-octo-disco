import type { NextFunction, Request, RequestHandler, Response } from "express";
import { logger } from "../logger.js";

/** Returns true when the token's owner has at least one verified two-factor method. */
export type MfaLookup = (accessToken: string) => Promise<boolean>;

/**
 * Asks Supabase Auth (with the USER's own token — no service key needed) whether the user has a verified factor.
 * Throws if Supabase can't be reached, so the caller can fail closed.
 */
export function createSupabaseMfaLookup(supabaseUrl: string, publishableKey: string, timeoutMs = 4000): MfaLookup {
  const url = `${supabaseUrl.replace(/\/+$/, "")}/auth/v1/user`;
  return async (accessToken) => {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}`, apikey: publishableKey },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`auth lookup failed: ${res.status}`);
    const user = (await res.json()) as { factors?: { status?: string }[] };
    return (user.factors ?? []).some((f) => f.status === "verified");
  };
}

/**
 * A password-only (aal1) session for an account that has two-factor enrolled is only half signed in.
 * Without this, an attacker holding just the password could skip the code prompt and call the API directly.
 * Runs after requireAuth. Fails closed if the lookup is unavailable.
 */
export function requireMfaWhenEnrolled(lookup: MfaLookup, ttlMs = 60_000): RequestHandler {
  const cache = new Map<string, { enrolled: boolean; until: number }>();
  return async (req: Request, res: Response, next: NextFunction) => {
    const auth = req.auth;
    if (!auth) return next(); // requireAuth already ran; nothing to judge
    if (auth.aal === "aal2") return next();

    const key = `${auth.userId}:${auth.sessionId ?? ""}`;
    const hit = cache.get(key);
    let enrolled: boolean;
    if (hit && hit.until > Date.now()) {
      enrolled = hit.enrolled;
    } else {
      try {
        enrolled = await lookup(String(res.locals["accessToken"]));
      } catch (err) {
        logger.error({ reqId: req.id, err: err instanceof Error ? err.message : "unknown" }, "mfa lookup failed; refusing request");
        return void res.status(503).json({ error: { code: "auth_unavailable", message: "Could not verify your sign-in level. Try again shortly." } });
      }
      if (cache.size > 10_000) cache.clear();
      // Cache only "not enrolled" briefly; "enrolled" is cached too but a successful aal2 sign-in bypasses this check entirely.
      cache.set(key, { enrolled, until: Date.now() + ttlMs });
    }

    if (enrolled) {
      return void res.status(403).json({ error: { code: "mfa_required", message: "Two-factor verification is required for this account." } });
    }
    next();
  };
}
