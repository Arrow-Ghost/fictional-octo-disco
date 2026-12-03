import express from "express";
import sharp from "sharp";
import { createServiceApp } from "./common.js";
import { HttpError } from "../http/errors.js";
import { MAX_INPUT_PIXELS, looksLikePng } from "../security/upload.js";

export type ImageServiceName = "detection" | "safety";

const CAPABILITIES: Record<ImageServiceName, string[]> = {
  detection: ["object", "currency", "face"],
  safety: ["fire", "knife"],
};

/**
 * Detection and safety share one pipeline. The gateway has already re-encoded the upload as PNG;
 * this service checks the bytes again (defence in depth) and then hands the image to a model.
 *
 * No model is connected yet: `detections` / `hazards` stay empty and `status` says so, so the UI never
 * shows invented results. Plug a real model in at the marked line.
 */
export function createImageServiceApp(name: ImageServiceName, secret: string) {
  return createServiceApp(name, secret, (app) => {
    app.post("/analyze", express.raw({ type: "image/png", limit: "6mb" }), async (req, res) => {
      const body: unknown = req.body;
      if (!Buffer.isBuffer(body) || !looksLikePng(body)) {
        throw new HttpError(415, "unsupported_media_type", "Expected a sanitised PNG image");
      }

      const image = sharp(body, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" });
      const [meta, stats] = await Promise.all([image.metadata(), image.stats()]);
      const means = stats.channels.slice(0, 3).map((c) => c.mean);
      const brightness = means.reduce((a, b) => a + b, 0) / (means.length * 255);

      // ── Model integration point ─────────────────────────────────────────────
      // Run object / currency / face (detection) or fire / knife (safety) inference here
      // and return the results in `detections` / `hazards`.
      // ────────────────────────────────────────────────────────────────────────
      const findings = { detections: [] as unknown[], hazards: [] as unknown[] };

      res.json({
        service: name,
        status: "model_not_connected" as const,
        supports: CAPABILITIES[name],
        ...(name === "detection" ? { detections: findings.detections } : { hazards: findings.hazards }),
        image: {
          width: meta.width ?? 0,
          height: meta.height ?? 0,
          bytes: body.length,
          brightness: Math.round(brightness * 100) / 100,
          dominant: [stats.dominant.r, stats.dominant.g, stats.dominant.b],
        },
      });
    });
  });
}
