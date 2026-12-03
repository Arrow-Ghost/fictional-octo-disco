import helmet from "helmet";
import type { NextFunction, Request, RequestHandler, Response } from "express";

/** Security headers for an API that only ever returns JSON. */
export function securityHeaders(): RequestHandler[] {
  const base = helmet({
    // An API never needs to load or run anything, so the policy allows nothing.
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] },
    },
    referrerPolicy: { policy: "no-referrer" },
    strictTransportSecurity: { maxAge: 63_072_000, includeSubDomains: true, preload: true },
    crossOriginResourcePolicy: { policy: "same-site" },
  });

  const extras = (_req: Request, res: Response, next: NextFunction) => {
    res.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
    res.set("Cache-Control", "no-store");
    next();
  };
  return [base, extras];
}
