import { Router } from "express";
import type { Deps } from "../deps.js";
import { parsed, patchMeSchema, validate } from "../security/validation.js";

export function meRouter({ repo }: Deps) {
  const router = Router();

  router.get("/", async (req, res) => {
    const auth = req.auth!;
    const profile = await repo.upsertProfile(auth.userId, auth.email ?? "");
    res.json({
      user: { id: auth.userId, email: auth.email, aal: auth.aal, sessionExpiresAt: auth.expiresAt },
      profile: { displayName: profile.displayName, createdAt: profile.createdAt },
    });
  });

  router.patch("/", validate(patchMeSchema, "body"), async (req, res) => {
    const auth = req.auth!;
    const { displayName } = parsed<{ displayName: string }>(res);
    await repo.upsertProfile(auth.userId, auth.email ?? "");
    const profile = await repo.updateDisplayName(auth.userId, displayName);
    await repo.addAudit({ userId: auth.userId, action: "profile_updated", ip: req.ip ?? null, userAgent: req.get("user-agent") ?? null });
    res.json({ profile: { displayName: profile.displayName, createdAt: profile.createdAt } });
  });

  return router;
}
