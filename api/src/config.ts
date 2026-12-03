import { z } from "zod";

const csv = (value: string) =>
  value
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),

    // Supabase Auth: we only need the project URL. Tokens are verified against its public keys (JWKS).
    SUPABASE_URL: z.string().url(),
    // Public (publishable/anon) key. Needed so the gateway can ask Supabase whether a user has 2FA enrolled.
    SUPABASE_PUBLISHABLE_KEY: z.string().min(20).optional(),
    // Refuse password-only (aal1) tokens for accounts that have two-factor enrolled.
    ENFORCE_MFA: z.enum(["true", "false", "1", "0"]).default("true").transform((v) => v === "true" || v === "1"),
    SUPABASE_JWT_AUDIENCE: z.string().min(1).default("authenticated"),
    // Only for older projects that still sign with the legacy shared secret (HS256).
    SUPABASE_JWT_SECRET: z.string().min(32).optional(),

    ALLOWED_ORIGINS: z.string().default("http://localhost:5173").transform(csv),
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),

    // Shared secret that proves a request came from the gateway (gateway -> services).
    INTERNAL_SERVICE_SECRET: z.string().min(32, "INTERNAL_SERVICE_SECRET must be at least 32 characters"),
    NAVIGATION_URL: z.string().url().default("http://127.0.0.1:4101"),
    DETECTION_URL: z.string().url().default("http://127.0.0.1:4102"),
    SAFETY_URL: z.string().url().default("http://127.0.0.1:4103"),
    SERVICE_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(8_000),

    // "memory" is a no-database mode for local demos. It is refused in production.
    DD_REPO: z.enum(["prisma", "memory"]).default("prisma"),
    DATABASE_URL: z.string().optional(),

    RATE_LIMIT_GLOBAL: z.coerce.number().int().min(1).default(300), // per IP per 15 minutes
    RATE_LIMIT_UPLOAD: z.coerce.number().int().min(1).default(10), // per user per minute
  })
  .superRefine((cfg, ctx) => {
    if (cfg.NODE_ENV === "production" && cfg.DD_REPO === "memory") {
      ctx.addIssue({ code: "custom", message: "DD_REPO=memory is not allowed in production", path: ["DD_REPO"] });
    }
    if (cfg.ENFORCE_MFA && !cfg.SUPABASE_PUBLISHABLE_KEY) {
      ctx.addIssue({ code: "custom", message: "SUPABASE_PUBLISHABLE_KEY is required (or set ENFORCE_MFA=false)", path: ["SUPABASE_PUBLISHABLE_KEY"] });
    }
    if (cfg.DD_REPO === "prisma" && !cfg.DATABASE_URL) {
      ctx.addIssue({ code: "custom", message: "DATABASE_URL is required when DD_REPO=prisma", path: ["DATABASE_URL"] });
    }
    if (cfg.NODE_ENV === "production") {
      for (const origin of cfg.ALLOWED_ORIGINS) {
        if (origin === "*") {
          ctx.addIssue({ code: "custom", message: "ALLOWED_ORIGINS must not contain *", path: ["ALLOWED_ORIGINS"] });
        }
      }
    }
  });

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join(".") || "env"}: ${i.message}`);
    throw new Error(`Invalid configuration:\n${lines.join("\n")}`);
  }
  return parsed.data;
}

export function supabaseIssuer(cfg: Pick<Config, "SUPABASE_URL">): string {
  return `${cfg.SUPABASE_URL.replace(/\/+$/, "")}/auth/v1`;
}
