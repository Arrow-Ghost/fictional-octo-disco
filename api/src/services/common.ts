import express, { type Express } from "express";
import helmet from "helmet";
import { errorHandler, notFound } from "../http/errors.js";
import { requireInternal, type ServiceName } from "../security/internalToken.js";

/**
 * Shared shell for a microservice. Every route except /health requires a valid internal token
 * that the gateway signed for THIS service, so a service cannot be called directly from the internet
 * (and in deployment it is bound to a private address as well).
 */
export function createServiceApp(name: ServiceName, secret: string, register: (app: Express) => void): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    }),
  );
  app.get("/health", (_req, res) => void res.json({ service: name, status: "ok" }));
  app.use(requireInternal(secret, name));
  register(app);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
