import { describe, expect, it } from "vitest";
import { decodesToServiceRole, parseEnv } from "../src/env";
import { assessPassword } from "../src/lib/passwordStrength";
import { REMEMBER_KEY, createRememberStorage, type KV } from "../src/lib/storage";
import { check, displayName, email, newPassword } from "../src/lib/validators";
import { buildCsp } from "../vite.config";
import { z } from "zod";

const kv = (): KV & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};

describe("password strength", () => {
  it.each(["", "abc", "password", "Password1", "qwerty123456", "aaaaaaaaaaaa"])("rates %j as not acceptable", (p) => {
    expect(assessPassword(p).score).toBeLessThan(3);
  });
  it.each(["correct-horse-battery-staple", "Tr1cky!Violet-Harbour9"])("rates %j as good or strong", (p) => {
    expect(assessPassword(p).score).toBeGreaterThanOrEqual(3);
  });
  it("penalises passwords containing the user's email name", () => {
    expect(assessPassword("shrishverma-2026!X", ["shrishverma@example.com"]).score).toBeLessThan(3);
  });
});

describe("validators", () => {
  it("normalises and validates email", () => {
    expect(email.parse("  Test@Example.COM ")).toBe("test@example.com");
    expect(email.safeParse("not-an-email").success).toBe(false);
  });
  it.each(["<script>alert(1)</script>", "'; DROP TABLE x;--", "a<b", "javascript:alert(1)"])("rejects display name %j", (n) => {
    expect(displayName.safeParse(n).success).toBe(false);
  });
  it.each(["O’Brien", "Anne-Marie", "यामिनी", "李雷"])("accepts display name %j", (n) => {
    expect(displayName.safeParse(n).success).toBe(true);
  });
  it("enforces the password policy and length cap", () => {
    const s = newPassword();
    expect(s.safeParse("short").success).toBe(false);
    expect(s.safeParse("a".repeat(80)).success).toBe(false);
    expect(s.safeParse("correct-horse-battery-staple").success).toBe(true);
  });
  it("check() returns the first message per field", () => {
    const r = check(z.object({ email }), { email: "x" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors["email"]).toBeTruthy();
  });
});

describe("remember-me storage", () => {
  it("persists to localStorage when remembered, and never leaves a copy in sessionStorage", () => {
    const local = kv(), session = kv();
    const s = createRememberStorage(local, session);
    s.setRemember(true);
    s.adapter.setItem("sb-token", "abc");
    expect(local.data.get("sb-token")).toBe("abc");
    expect(session.data.has("sb-token")).toBe(false);
  });
  it("uses sessionStorage only when not remembered and clears any persistent copy", () => {
    const local = kv(), session = kv();
    const s = createRememberStorage(local, session);
    s.setRemember(true);
    s.adapter.setItem("sb-token", "old");
    s.setRemember(false);
    s.adapter.setItem("sb-token", "new");
    expect(session.data.get("sb-token")).toBe("new");
    expect(local.data.has("sb-token")).toBe(false);
    expect(local.data.get(REMEMBER_KEY)).toBe("0");
    expect(s.adapter.getItem("sb-token")).toBe("new");
  });
  it("removeItem clears both stores", () => {
    const local = kv(), session = kv();
    const s = createRememberStorage(local, session);
    local.setItem("k", "1");
    session.setItem("k", "1");
    s.adapter.removeItem("k");
    expect(s.adapter.getItem("k")).toBeNull();
  });
});

describe("environment safety", () => {
  const good = { VITE_SUPABASE_URL: "https://abc.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abcdefghijklmnop" };
  it("accepts a publishable key", () => expect(parseEnv(good).ok).toBe(true));
  it("refuses a sb_secret_ key in the browser", () => {
    expect(parseEnv({ ...good, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_abcdefghijklmnopqrstuvwxyz" }).ok).toBe(false);
  });
  it("refuses a legacy service_role JWT in the browser", () => {
    const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
    const jwt = `${b64({ alg: "HS256" })}.${b64({ role: "service_role" })}.sig`;
    expect(decodesToServiceRole(jwt)).toBe(true);
    expect(parseEnv({ ...good, VITE_SUPABASE_PUBLISHABLE_KEY: jwt }).ok).toBe(false);
    const anon = `${b64({ alg: "HS256" })}.${b64({ role: "anon" })}.sigsigsigsigsigsigsig`;
    expect(parseEnv({ ...good, VITE_SUPABASE_PUBLISHABLE_KEY: anon }).ok).toBe(true);
  });
  it("reports missing config", () => expect(parseEnv({}).ok).toBe(false));
});

describe("content security policy", () => {
  const csp = buildCsp({ supabase: "https://abc.supabase.co/some/path", api: "http://localhost:4000/" });
  it("denies by default and allows no inline or eval scripts", () => {
    expect(csp).toContain("default-src 'none'");
    expect(csp).toMatch(/script-src 'self'(;|$)/);
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
  });
  it("only allows connections to self, Supabase and the API", () => {
    expect(csp).toContain("connect-src 'self' https://abc.supabase.co http://localhost:4000");
  });
  it("blocks plugins, base tag hijack and foreign form posts", () => {
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("form-action 'self'");
  });
});
