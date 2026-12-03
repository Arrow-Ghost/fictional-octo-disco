import { z } from "zod";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, assessPassword } from "./passwordStrength";

export const email = z.string().trim().toLowerCase().min(3, "Enter your email").max(254).email("Enter a valid email address");

/** Same allow-list the API enforces, so the client rejects what the server would. */
export const displayName = z
  .string()
  .trim()
  .min(1, "Enter your name")
  .max(60, "Keep it under 60 characters")
  .regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .'’-]*$/u, "Use letters, numbers, spaces and . ' - only");

export const newPassword = (context: () => string[] = () => []) =>
  z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`)
    .max(MAX_PASSWORD_LENGTH, `Use at most ${MAX_PASSWORD_LENGTH} characters`)
    .refine((p) => assessPassword(p, context()).score >= 3, "That password is too easy to guess — see the hints below");

export const totpCode = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code");

export type FieldErrors<T extends string> = Partial<Record<T, string>>;

/** Runs a Zod schema over a plain object and returns per-field messages (first error per field). */
export function check<T extends string>(schema: z.ZodTypeAny, value: unknown): { ok: true; data: Record<string, unknown> } | { ok: false; errors: FieldErrors<T> } {
  const r = schema.safeParse(value);
  if (r.success) return { ok: true, data: r.data as Record<string, unknown> };
  const errors: FieldErrors<T> = {};
  for (const issue of r.error.issues) {
    const key = String(issue.path[0] ?? "form") as T;
    errors[key] ??= issue.message;
  }
  return { ok: false, errors };
}
