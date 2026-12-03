import { Router } from "express";
import type { Deps } from "../deps.js";
import { auditEventSchema, auditQuerySchema, parsed, validate } from "../security/validation.js";

export function auditRouter({ repo }: Deps) {
  const router = Router();

  // A user can only ever read their own events: the id comes from the verified token.
  router.get("/", validate(auditQuerySchema, "query"), async (req, res) => {
    const { limit } = parsed<{ limit: number }>(res);
    const events = await repo.listAudit(req.auth!.userId, limit);
    res.json({ events });
  });

  // Lets the client record security-relevant account events (sign-in, password change, MFA).
  router.post("/event", validate(auditEventSchema, "body"), async (req, res) => {
    const { action, method } = parsed<{ action: string; method?: string }>(res);
    await repo.addAudit({
      userId: req.auth!.userId,
      action,
      ip: req.ip ?? null,
      userAgent: req.get("user-agent") ?? null,
      ...(method ? { meta: { method } } : {}),
    });
    res.status(204).end();
  });

  return router;
}
