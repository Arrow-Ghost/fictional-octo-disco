import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type { Express } from "express";
import { SignJWT, createLocalJWKSet, decodeJwt, exportJWK, generateKeyPair, type JWTPayload } from "jose";
import sharp from "sharp";
import { createApp } from "../src/app.js";
import { loadConfig, supabaseIssuer, type Config } from "../src/config.js";
import { MemoryRepo } from "../src/repo/memory.js";
import { createTokenVerifier } from "../src/security/jwt.js";
import { HttpServiceClient } from "../src/serviceClient.js";
import { createImageServiceApp } from "../src/services/imageService.js";
import { createNavigationApp } from "../src/services/navigation.js";

export const USER_A = "11111111-1111-4111-8111-111111111111";
export const USER_B = "22222222-2222-4222-8222-222222222222";
export const SECRET = "test-internal-secret-0123456789abcdef0123456789";
export const ORIGIN = "http://localhost:5173";

export interface Harness {
  app: Express;
  config: Config;
  repo: MemoryRepo;
  config_: Config;
  token: (sub?: string, extra?: JWTPayload, opts?: { exp?: string | number; iss?: string; aud?: string; kid?: string }) => Promise<string>;
  foreignToken: (sub?: string) => Promise<string>;
  /** User ids that have a verified authenticator (what Supabase would report). */
  enrolled: Set<string>;
  mfaLookup: { down: boolean; calls: number };
  close: () => Promise<void>;
}

const listen = (app: Express) =>
  new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

export async function makeHarness(overrides: Record<string, string> = {}): Promise<Harness> {
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const other = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "ES256", use: "sig" };
  const jwks = createLocalJWKSet({ keys: [jwk] });

  const servers = await Promise.all([
    listen(createNavigationApp(SECRET)),
    listen(createImageServiceApp("detection", SECRET)),
    listen(createImageServiceApp("safety", SECRET)),
  ]);
  const port = (s: Server) => (s.address() as AddressInfo).port;

  const config = loadConfig({
    NODE_ENV: "test",
    SUPABASE_URL: "https://proj.supabase.co",
    INTERNAL_SERVICE_SECRET: SECRET,
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testtesttesttesttest",
    DD_REPO: "memory",
    ALLOWED_ORIGINS: ORIGIN,
    NAVIGATION_URL: `http://127.0.0.1:${port(servers[0])}`,
    DETECTION_URL: `http://127.0.0.1:${port(servers[1])}`,
    SAFETY_URL: `http://127.0.0.1:${port(servers[2])}`,
    ...overrides,
  } as NodeJS.ProcessEnv);

  const repo = new MemoryRepo();
  const verify = createTokenVerifier({
    issuer: supabaseIssuer(config),
    audience: config.SUPABASE_JWT_AUDIENCE,
    getKey: jwks,
    algorithms: ["ES256", "RS256"],
  });
  const enrolled = new Set<string>();
  const mfaLookup = { down: false, calls: 0 };
  const app = createApp({
    config, repo, verify, services: new HttpServiceClient(config), jwtAlgorithms: ["ES256", "RS256"],
    mfaLookup: async (token) => {
      mfaLookup.calls++;
      if (mfaLookup.down) throw new Error("supabase unreachable");
      return enrolled.has(String(decodeJwt(token).sub));
    },
  });

  const sign = (key: CryptoKey) => async (sub = USER_A, extra: JWTPayload = {}, o: { exp?: string | number; iss?: string; aud?: string; kid?: string } = {}) =>
    new SignJWT({ role: "authenticated", email: `${sub.slice(0, 4)}@example.com`, aal: "aal1", session_id: "s1", ...extra })
      .setProtectedHeader({ alg: "ES256", kid: o.kid ?? "k1" })
      .setSubject(sub)
      .setIssuer(o.iss ?? supabaseIssuer(config))
      .setAudience(o.aud ?? "authenticated")
      .setIssuedAt()
      .setExpirationTime(o.exp ?? "10m")
      .sign(key);

  return {
    app,
    config,
    config_: config,
    repo,
    enrolled,
    mfaLookup,
    token: sign(privateKey),
    foreignToken: (sub = USER_A) => sign(other.privateKey)(sub),
    close: async () => void (await Promise.all(servers.map((s) => new Promise((r) => s.close(r))))),
  };
}

export const png = (w = 40, h = 30) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: 200, g: 80, b: 40 } } }).png().toBuffer();

export const jpegWithExif = () =>
  sharp({ create: { width: 64, height: 64, channels: 3, background: "#336699" } })
    .withExif({ IFD0: { Copyright: "SECRET-OWNER", Artist: "SECRET-ARTIST" } })
    .jpeg()
    .toBuffer();

export const b64url = (v: unknown) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
