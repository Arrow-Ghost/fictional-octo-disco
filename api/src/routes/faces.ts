import { Router } from "express";
import type { Deps } from "../deps.js";
import { HttpError } from "../http/errors.js";
import { faceCreateSchema, faceMatchSchema, parsed, uuidParam, validate } from "../security/validation.js";
import { z } from "zod";

export function facesRouter({ repo }: Deps) {
  const router = Router();

  router.get("/", async (req, res) => {
    res.json({ faces: await repo.listFaces(req.auth!.userId) });
  });

  router.post("/", validate(faceCreateSchema, "body"), async (req, res) => {
    const { label, embedding } = parsed<{ label: string; embedding: number[] }>(res);
    const face = await repo.addFace(req.auth!.userId, label, embedding);
    res.status(201).json({ face });
  });

  // pgvector similarity search over THIS user's saved faces only.
  router.post("/match", validate(faceMatchSchema, "body"), async (req, res) => {
    const { embedding, limit } = parsed<{ embedding: number[]; limit: number }>(res);
    res.json({ matches: await repo.findSimilarFaces(req.auth!.userId, embedding, limit) });
  });

  router.delete("/:id", validate(z.object({ id: uuidParam }), "params"), async (req, res) => {
    const { id } = parsed<{ id: string }>(res);
    // Owner-scoped delete: another user's id looks exactly like a missing id (404), so ids cannot be probed.
    const deleted = await repo.deleteFace(req.auth!.userId, id);
    if (!deleted) throw new HttpError(404, "not_found", "Not found");
    res.status(204).end();
  });

  return router;
}
