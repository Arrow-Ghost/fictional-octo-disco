import multer from "multer";
import { fileTypeFromBuffer } from "file-type";
import sharp from "sharp";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_INPUT_PIXELS = 24_000_000; // decompression-bomb guard
export const MAX_OUTPUT_EDGE = 1280;

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Memory storage with hard caps: one file, 5 MB. Nothing is ever written to disk or executed. */
export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, parts: 3 },
});

export class ImageRejected extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ImageRejected";
  }
}

export interface SanitizedImage {
  png: Buffer;
  width: number;
  height: number;
  originalType: string;
  originalBytes: number;
}

/**
 * 1. Identify the real type from the file's bytes (the filename and Content-Type are attacker-controlled).
 * 2. Decode and re-encode as PNG. This removes EXIF (including GPS), embedded scripts and polyglot payloads.
 * 3. Cap decoded pixels and output size.
 */
export async function sanitizeImage(input: Buffer): Promise<SanitizedImage> {
  const detected = await fileTypeFromBuffer(input);
  if (!detected || !ALLOWED_TYPES.has(detected.mime)) {
    throw new ImageRejected(415, "unsupported_media_type", "Only JPEG, PNG or WebP images are accepted");
  }
  try {
    const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" })
      .rotate()
      .resize({ width: MAX_OUTPUT_EDGE, height: MAX_OUTPUT_EDGE, fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer({ resolveWithObject: true });
    return { png: data, width: info.width, height: info.height, originalType: detected.mime, originalBytes: input.length };
  } catch {
    throw new ImageRejected(422, "invalid_image", "The image could not be processed");
  }
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export function looksLikePng(buf: Buffer): boolean {
  return buf.length > 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE);
}
