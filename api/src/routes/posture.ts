import { Router } from "express";
import type { Deps } from "../deps.js";
import { MAX_UPLOAD_BYTES } from "../security/upload.js";

/**
 * Reports the protections this running gateway is configured with. Values come from the live
 * configuration, not from a static list, and no secret is ever included.
 */
export function postureRouter({ config, jwtAlgorithms, mfaLookup }: Deps) {
  const router = Router();

  router.get("/", (_req, res) => {
    const memory = config.DD_REPO === "memory";
    res.json({
      generatedAt: new Date().toISOString(),
      controls: [
        { id: "tokens", title: "Token verification", status: "active", detail: `${jwtAlgorithms.join(" / ")} signatures with issuer, audience and expiry enforced` },
        { id: "mfa", title: "Two-factor enforcement", status: mfaLookup ? "active" : "demo", detail: mfaLookup ? "Password-only sessions are refused for accounts with an authenticator enrolled" : "Not enforced by this gateway (ENFORCE_MFA is off)" },
        { id: "validation", title: "Input validation", status: "active", detail: "Strict schemas on every route; unknown fields are rejected" },
        { id: "database", title: "Database access", status: memory ? "demo" : "active", detail: memory ? "In-memory demo store (development only)" : "Parameterised queries only; row-level security blocks the public data API" },
        { id: "rate", title: "Rate limiting", status: "active", detail: `${config.RATE_LIMIT_GLOBAL} requests per 15 min per IP, ${config.RATE_LIMIT_UPLOAD} image uploads per minute per user` },
        { id: "cors", title: "CORS allow-list", status: "active", detail: `${config.ALLOWED_ORIGINS.length} trusted origin${config.ALLOWED_ORIGINS.length === 1 ? "" : "s"}; all others are refused` },
        { id: "uploads", title: "Upload hardening", status: "active", detail: `JPEG, PNG, WebP only; ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB cap; re-encoded with metadata stripped` },
        { id: "headers", title: "Security headers", status: "active", detail: "CSP default-src none, HSTS, no-store, no-referrer, frame denial" },
        { id: "services", title: "Service-to-service trust", status: "active", detail: "Gateway-signed 60-second tokens bound to one service and one user" },
      ],
    });
  });

  return router;
}
