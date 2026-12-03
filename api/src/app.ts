import { randomUUID } from "node:crypto";
import cors from "cors";
import express, { type Express, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import type { Deps } from "./deps.js";
import { HttpError, errorHandler, notFound } from "./http/errors.js";
import { logger } from "./logger.js";
import { analysisRouter } from "./routes/analysis.js";
import { auditRouter } from "./routes/audit.js";
import { facesRouter } from "./routes/faces.js";
import { meRouter } from "./routes/me.js";
import { postureRouter } from "./routes/posture.js";
import { securityHeaders } from "./security/headers.js";
import { requireAuth } from "./security/jwt.js";
import { requireMfaWhenEnrolled } from "./security/mfa.js";
import { ipLimiter } from "./security/rateLimit.js";

/** Makes sure a profile row exists for the authenticated user (needed for foreign keys), with a small cache. */
function ensureProfile(deps: Deps): RequestHandler {
  const seen = new Set<string>();
  return async (req: Request, _res: Response, next: NextFunction) => {
    const auth = req.auth!;
    if (!seen.has(auth.userId)) {
      await deps.repo.upsertProfile(auth.userId, auth.email ?? "");
      if (seen.size > 10_000) seen.clear();
      seen.add(auth.userId);
    }
    next();
  };
}

export function createApp(deps: Deps): Express {
  const { config } = deps;
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.TRUST_PROXY);

  // Request id and a small access log (path only: query strings and tokens are never logged).
  app.use((req, res, next) => {
    req.id = randomUUID();
    res.set("X-Request-Id", req.id);
    const started = Date.now();
    res.on("finish", () => {
      logger.info({ reqId: req.id, method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - started, user: req.auth?.userId }, "request");
    });
    next();
  });

  app.use(...securityHeaders());

  // CORS allow-list. A browser request from any other origin is refused outright (403).
  const allowed = new Set(config.ALLOWED_ORIGINS);
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowed.has(origin)) return callback(null, true);
        callback(new HttpError(403, "origin_not_allowed", "Origin not allowed"));
      },
      methods: ["GET", "POST", "PATCH", "DELETE"],
      allowedHeaders: ["Authorization", "Content-Type"],
      maxAge: 600,
    }),
  );

  app.use(ipLimiter(config.RATE_LIMIT_GLOBAL));
  app.use(express.json({ limit: "32kb", strict: true }));

  app.get("/health", (_req, res) => void res.json({ status: "ok" }));

  // Everything under /api requires a verified Supabase access token.
  app.use("/api", requireAuth(deps.verify));
  if (deps.mfaLookup) app.use("/api", requireMfaWhenEnrolled(deps.mfaLookup));
  app.use("/api", ensureProfile(deps));
  app.use("/api/me", meRouter(deps));
  app.use("/api/audit", auditRouter(deps));
  app.use("/api/faces", facesRouter(deps));
  app.use("/api/security/posture", postureRouter(deps));
  app.use("/api", analysisRouter(deps));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
