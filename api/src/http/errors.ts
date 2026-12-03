import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { logger } from "../logger.js";
import { ImageRejected } from "../security/upload.js";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function notFound(_req: Request, res: Response) {
  res.status(404).json({ error: { code: "not_found", message: "Not found" } });
}

/**
 * One place that turns every failure into a safe response.
 * Clients get a code and a short message and the request id. Stack traces, SQL errors and file paths
 * are logged on the server and never sent.
 */
export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(err);

  const send = (status: number, code: string, message: string) =>
    void res.status(status).json({ error: { code, message, requestId: req.id } });

  if (err instanceof HttpError) return send(err.status, err.code, err.message);
  if (err instanceof ImageRejected) return send(err.status, err.code, err.message);
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") return send(413, "payload_too_large", "The file is too large (5 MB maximum)");
    return send(400, "invalid_upload", "The upload is not valid");
  }

  const type = (err as { type?: string } | null)?.type;
  if (type === "entity.too.large") return send(413, "payload_too_large", "The request body is too large");
  if (type === "entity.parse.failed" || type === "encoding.unsupported" || type === "charset.unsupported") {
    return send(400, "invalid_request", "The request body could not be read");
  }

  logger.error({ err, reqId: req.id, path: req.path }, "unhandled error");
  return send(500, "internal_error", "Something went wrong");
}
