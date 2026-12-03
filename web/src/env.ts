import { z } from "zod";

const schema = z.object({
  VITE_SUPABASE_URL: z.string().url("must be a full URL, e.g. https://abcd.supabase.co"),
  VITE_SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .min(20, "looks too short to be a key")
    // The service-role / secret key must never reach a browser bundle.
    .refine((k) => !k.startsWith("sb_secret_"), "this is a SECRET key — use the publishable key instead")
    .refine((k) => !decodesToServiceRole(k), "this is a service_role key — use the publishable/anon key instead"),
  VITE_API_URL: z.string().url().default("http://localhost:4000"),
});

/** Legacy keys are JWTs; refuse one whose role claim is service_role. */
export function decodesToServiceRole(key: string): boolean {
  const part = key.split(".")[1];
  if (!part) return false;
  try {
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    return (JSON.parse(json) as { role?: string }).role === "service_role";
  } catch {
    return false;
  }
}

export type AppEnv = z.infer<typeof schema>;
export type EnvResult = { ok: true; env: AppEnv } | { ok: false; problems: string[] };

export function parseEnv(raw: Record<string, unknown>): EnvResult {
  const result = schema.safeParse(raw);
  if (result.success) return { ok: true, env: { ...result.data, VITE_API_URL: result.data.VITE_API_URL.replace(/\/+$/, "") } };
  return { ok: false, problems: result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
}

export const envResult = parseEnv(import.meta.env as Record<string, unknown>);
