import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

const base = {
  SUPABASE_URL: "https://proj.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testtesttesttesttest",
  INTERNAL_SERVICE_SECRET: "x".repeat(40),
  DATABASE_URL: "postgresql://u:p@h:5432/db",
} as NodeJS.ProcessEnv;

describe("configuration safety", () => {
  it("accepts a valid production config", () => {
    expect(() => loadConfig({ ...base, NODE_ENV: "production", ALLOWED_ORIGINS: "https://app.example.com" })).not.toThrow();
  });
  it("refuses the in-memory store in production", () => {
    expect(() => loadConfig({ ...base, NODE_ENV: "production", DD_REPO: "memory" })).toThrow(/memory/);
  });
  it("refuses a wildcard CORS origin in production", () => {
    expect(() => loadConfig({ ...base, NODE_ENV: "production", ALLOWED_ORIGINS: "*" })).toThrow(/ALLOWED_ORIGINS/);
  });
  it("refuses a short internal service secret", () => {
    expect(() => loadConfig({ ...base, INTERNAL_SERVICE_SECRET: "short" })).toThrow(/INTERNAL_SERVICE_SECRET/);
  });
  it("requires the publishable key while 2FA enforcement is on", () => {
    const { SUPABASE_PUBLISHABLE_KEY: _drop, ...rest } = base;
    expect(() => loadConfig(rest as NodeJS.ProcessEnv)).toThrow(/SUPABASE_PUBLISHABLE_KEY/);
    expect(() => loadConfig({ ...rest, ENFORCE_MFA: "false" } as NodeJS.ProcessEnv)).not.toThrow();
  });
  it("requires DATABASE_URL for the Prisma store", () => {
    const { DATABASE_URL: _d, ...rest } = base;
    expect(() => loadConfig(rest as NodeJS.ProcessEnv)).toThrow(/DATABASE_URL/);
  });
});
