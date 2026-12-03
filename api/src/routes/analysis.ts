import { Router } from "express";
import type { Deps } from "../deps.js";
import { HttpError } from "../http/errors.js";
import { userLimiter } from "../security/rateLimit.js";
import { imageUpload, sanitizeImage } from "../security/upload.js";
import { parsed, routeSchema, validate } from "../security/validation.js";

export function analysisRouter({ config, repo, services }: Deps) {
  const router = Router();

  router.post("/navigation/route", validate(routeSchema, "body"), async (req, res) => {
    const body = parsed<{ from: unknown; to: unknown }>(res);
    res.json(await services.navigation(req.auth!.userId, body));
  });

  const imageRoutes = [
    { path: "/detection/analyze", service: "detection" },
    { path: "/safety/scan", service: "safety" },
  ] as const;

  for (const { path, service } of imageRoutes) {
    router.post(path, userLimiter(config.RATE_LIMIT_UPLOAD), imageUpload.single("image"), async (req, res) => {
      if (!req.file) throw new HttpError(400, "missing_image", 'Attach an image in the "image" field');

      const clean = await sanitizeImage(req.file.buffer);
      const result = await services.analyzeImage(service, req.auth!.userId, clean.png);

      await repo.addAudit({ userId: req.auth!.userId, action: `${service}_run`, ip: req.ip ?? null, userAgent: req.get("user-agent") ?? null });
      res.json({
        ...result,
        pipeline: {
          originalType: clean.originalType,
          originalBytes: clean.originalBytes,
          sanitizedBytes: clean.png.length,
          reencodedAs: "image/png",
          metadataStripped: true,
        },
      });
    });
  }

  return router;
}
