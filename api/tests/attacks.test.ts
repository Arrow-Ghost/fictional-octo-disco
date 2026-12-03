import request from "supertest";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sanitizeImage } from "../src/security/upload.js";
import { toVectorLiteral } from "../src/repo/vector.js";
import { signInternalToken, verifyInternalToken } from "../src/security/internalToken.js";
import { createNavigationApp } from "../src/services/navigation.js";
import { ORIGIN, SECRET, USER_A, USER_B, b64url, jpegWithExif, makeHarness, png, type Harness } from "./helpers.js";
import sharp from "sharp";

let h: Harness;
beforeAll(async () => {
  h = await makeHarness();
});
afterAll(async () => {
  await h.close();
});

const auth = async (sub = USER_A) => ({ Authorization: `Bearer ${await h.token(sub)}` });
const vec = (n = 512, v = 0.1) => Array.from({ length: n }, () => v);

describe("authentication / JWT", () => {
  it("rejects requests with no token", async () => {
    const res = await request(h.app).get("/api/me");
    expect(res.status).toBe(401);
    expect(res.headers["www-authenticate"]).toContain("Bearer");
  });

  it("accepts a valid token", async () => {
    const res = await request(h.app).get("/api/me").set(await auth());
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(USER_A);
  });

  it.each([
    ["expired", async () => h.token(USER_A, {}, { exp: Math.floor(Date.now() / 1000) - 600 })],
    ["wrong issuer", async () => h.token(USER_A, {}, { iss: "https://evil.example/auth/v1" })],
    ["wrong audience", async () => h.token(USER_A, {}, { aud: "service_role" })],
    ["signed with someone else's key", async () => h.foreignToken()],
    ["non-authenticated role", async () => h.token(USER_A, { role: "anon" })],
    ["subject is not a UUID", async () => h.token("admin' OR 1=1--")],
    ["unknown key id", async () => h.token(USER_A, {}, { kid: "nope" })],
  ])("rejects a token that is %s", async (_name, make) => {
    const res = await request(h.app).get("/api/me").set("Authorization", `Bearer ${await make()}`);
    expect(res.status).toBe(401);
    expect(JSON.stringify(res.body)).not.toMatch(/expired|issuer|audience|signature/i);
  });

  it("rejects alg:none tokens", async () => {
    const t = `${b64url({ alg: "none", typ: "JWT" })}.${b64url({ sub: USER_A, role: "authenticated", iss: "x", aud: "authenticated", exp: 9999999999 })}.`;
    expect((await request(h.app).get("/api/me").set("Authorization", `Bearer ${t}`)).status).toBe(401);
  });

  it("rejects a tampered payload", async () => {
    const [hd, , sig] = (await h.token(USER_A)).split(".");
    const forged = b64url({ sub: USER_B, role: "authenticated", iss: "https://proj.supabase.co/auth/v1", aud: "authenticated", exp: 9999999999 });
    expect((await request(h.app).get("/api/me").set("Authorization", `Bearer ${hd}.${forged}.${sig}`)).status).toBe(401);
  });

  it("rejects HS256 confusion (public key / guessed secret used as HMAC secret)", async () => {
    const t = await new SignJWT({ role: "authenticated" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(USER_A)
      .setIssuer("https://proj.supabase.co/auth/v1")
      .setAudience("authenticated")
      .setExpirationTime("10m")
      .sign(new TextEncoder().encode("super-secret-super-secret-super-secret"));
    expect((await request(h.app).get("/api/me").set("Authorization", `Bearer ${t}`)).status).toBe(401);
  });

  it.each(["Bearer", "Bearer a", "Basic abc", "bearer x.y.z", "Bearer x.y.z extra", `Bearer ${"a".repeat(9000)}.b.c`])(
    "rejects malformed Authorization header %#",
    async (value) => {
      expect((await request(h.app).get("/api/me").set("Authorization", value)).status).toBe(401);
    },
  );

  it("does not accept the token in a query string or cookie", async () => {
    const t = await h.token();
    expect((await request(h.app).get(`/api/me?access_token=${t}`)).status).toBe(401);
    expect((await request(h.app).get("/api/me").set("Cookie", `sb-access-token=${t}`)).status).toBe(401);
  });
});

describe("two-factor enforcement (cannot be skipped by calling the API directly)", () => {
  const MFA_USER = "33333333-3333-4333-8333-333333333333";
  it("refuses a password-only token for an account that has 2FA enrolled", async () => {
    h.enrolled.add(MFA_USER);
    const res = await request(h.app).get("/api/me").set(await auth(MFA_USER));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("mfa_required");
  });
  it("accepts the same user once the session is aal2", async () => {
    const t = await h.token(MFA_USER, { aal: "aal2" });
    expect((await request(h.app).get("/api/me").set("Authorization", `Bearer ${t}`)).status).toBe(200);
  });
  it("cannot be bypassed by writing endpoints either", async () => {
    const res = await request(h.app).post("/api/faces").set(await auth(MFA_USER)).send({ label: "x", embedding: vec() });
    expect(res.status).toBe(403);
  });
  it("users without 2FA are not blocked", async () => {
    expect((await request(h.app).get("/api/me").set(await auth(USER_B))).status).toBe(200);
  });
  it("fails closed (503) when Supabase can't be asked", async () => {
    const other = "44444444-4444-4444-8444-444444444444";
    h.mfaLookup.down = true;
    try {
      expect((await request(h.app).get("/api/me").set(await auth(other))).status).toBe(503);
    } finally {
      h.mfaLookup.down = false;
    }
  });
  it("an aal2 token skips the lookup entirely (no extra latency)", async () => {
    const before = h.mfaLookup.calls;
    await request(h.app).get("/api/me").set("Authorization", `Bearer ${await h.token(USER_A, { aal: "aal2" })}`);
    expect(h.mfaLookup.calls).toBe(before);
  });
});

describe("SQL injection payloads", () => {
  const payloads = [
    "'; DROP TABLE profiles;--",
    "' OR '1'='1",
    "Robert'); DROP TABLE Students;--",
    "1; SELECT pg_sleep(10)",
    "\" OR \"\"=\"",
    "admin'/*",
    "' UNION SELECT email FROM profiles--",
  ];

  it.each(payloads)("display name %j is rejected by the allow-list", async (p) => {
    const res = await request(h.app).patch("/api/me").set(await auth()).send({ displayName: p });
    expect(res.status).toBe(400);
  });

  it("the profile is untouched after the attempts", async () => {
    const res = await request(h.app).get("/api/me").set(await auth());
    expect(res.status).toBe(200);
    expect(res.body.profile.displayName).toBeNull();
  });

  it("path parameter injection is rejected as a non-UUID", async () => {
    const res = await request(h.app).delete("/api/faces/1' OR '1'='1").set(await auth());
    expect(res.status).toBe(400);
  });

  it("query parameter injection is rejected", async () => {
    const res = await request(h.app).get("/api/audit?limit=1;DROP TABLE audit_logs").set(await auth());
    expect(res.status).toBe(400);
  });

  it("embedding values must be numbers (no SQL smuggled through the vector)", async () => {
    const bad = vec();
    (bad as unknown[])[0] = "1]'; DROP TABLE face_embeddings;--";
    const res = await request(h.app).post("/api/faces").set(await auth()).send({ label: "x", embedding: bad });
    expect(res.status).toBe(400);
    expect(() => toVectorLiteral(bad as number[])).toThrow();
    expect(() => toVectorLiteral([1, Number.NaN])).toThrow();
    expect(toVectorLiteral([1, 2.5, -3])).toBe("[1,2.5,-3]");
  });
});

describe("XSS payloads", () => {
  it.each([
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    "\"><svg/onload=alert(1)>",
    "javascript:alert(1)",
    "{{constructor.constructor('alert(1)')()}}",
  ])("display name %j is rejected, so it can never be stored", async (p) => {
    const res = await request(h.app).patch("/api/me").set(await auth()).send({ displayName: p });
    expect(res.status).toBe(400);
  });

  it("accepts legitimate names, including apostrophes and non-Latin scripts", async () => {
    for (const name of ["O’Brien", "Anne-Marie", "Śrīsh Verma", "यामिनी", "李雷"]) {
      const res = await request(h.app).patch("/api/me").set(await auth()).send({ displayName: name });
      expect(res.status, name).toBe(200);
      expect(res.body.profile.displayName).toBe(name);
    }
  });

  it("error responses never reflect attacker input", async () => {
    const res = await request(h.app).patch("/api/me").set(await auth()).send({ displayName: "<script>alert(1)</script>" });
    expect(JSON.stringify(res.body)).not.toContain("<script>");
  });

  it("API responses are JSON with nosniff and a locked-down CSP", async () => {
    const res = await request(h.app).get("/api/me").set(await auth());
    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["content-security-policy"]).toContain("default-src 'none'");
  });
});

describe("mass assignment / unexpected input", () => {
  it.each([
    [{ displayName: "Ok", role: "admin" }],
    [{ displayName: "Ok", id: USER_B }],
    [{ displayName: "Ok", email: "x@y.z" }],
    [{ displayName: 123 }],
    [{}],
  ])("rejects body %j", async (body) => {
    const res = await request(h.app).patch("/api/me").set(await auth()).send(JSON.stringify(body)).set("Content-Type", "application/json");
    expect(res.status).toBe(400);
  });

  it("rejects a __proto__ key smuggled in raw JSON (prototype pollution attempt)", async () => {
    const res = await request(h.app).patch("/api/me").set(await auth()).set("Content-Type", "application/json")
      .send('{"displayName":"Ok","__proto__":{"admin":true}}');
    expect(res.status).toBe(400);
    expect(({} as Record<string, unknown>)["admin"]).toBeUndefined();
  });

  it("returns 400 for malformed JSON without leaking parser details", async () => {
    const res = await request(h.app).patch("/api/me").set(await auth()).set("Content-Type", "application/json").send("{bad json");
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/SyntaxError|at JSON|node_modules/);
  });

  it("returns 413 for a body over the size cap", async () => {
    const res = await request(h.app).patch("/api/me").set(await auth()).send({ displayName: "a".repeat(64_000) });
    expect(res.status).toBe(413);
  });
});

describe("IDOR / broken access control", () => {
  it("user B cannot delete or see user A's face; deletion looks like a missing id", async () => {
    const created = await request(h.app).post("/api/faces").set(await auth(USER_A)).send({ label: "mum", embedding: vec() });
    expect(created.status).toBe(201);
    const id = created.body.face.id as string;

    expect((await request(h.app).delete(`/api/faces/${id}`).set(await auth(USER_B))).status).toBe(404);
    const listB = await request(h.app).get("/api/faces").set(await auth(USER_B));
    expect(listB.body.faces).toEqual([]);
    const matchB = await request(h.app).post("/api/faces/match").set(await auth(USER_B)).send({ embedding: vec() });
    expect(matchB.body.matches).toEqual([]);

    expect((await request(h.app).get("/api/faces").set(await auth(USER_A))).body.faces).toHaveLength(1);
    expect((await request(h.app).delete(`/api/faces/${id}`).set(await auth(USER_A))).status).toBe(204);
  });

  it("the audit log is scoped to the token's user and ignores a spoofed userId", async () => {
    await request(h.app).post("/api/audit/event").set(await auth(USER_A)).send({ action: "login", method: "password" });
    const res = await request(h.app).get(`/api/audit?userId=${USER_A}`).set(await auth(USER_B));
    expect([200, 400]).toContain(res.status);
    if (res.status === 200) expect(res.body.events).toEqual([]);
    expect((await request(h.app).get("/api/audit").set(await auth(USER_A))).body.events.length).toBeGreaterThan(0);
  });

  it("clients cannot invent audit actions", async () => {
    const res = await request(h.app).post("/api/audit/event").set(await auth()).send({ action: "admin_granted" });
    expect(res.status).toBe(400);
  });
});

describe("CORS", () => {
  it("allows the configured origin", async () => {
    const res = await request(h.app).get("/health").set("Origin", ORIGIN);
    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe(ORIGIN);
  });

  it.each(["https://evil.example", "null", "http://localhost:5173.evil.example", "http://localhost:5174"])("refuses origin %s", async (origin) => {
    const res = await request(h.app).get("/api/me").set("Origin", origin).set(await auth());
    expect(res.status).toBe(403);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("does not answer a pre-flight from a foreign origin", async () => {
    const res = await request(h.app).options("/api/me").set("Origin", "https://evil.example").set("Access-Control-Request-Method", "PATCH");
    expect(res.status).toBe(403);
  });
});

describe("security headers & information disclosure", () => {
  it("sets hardened headers and hides the framework", async () => {
    const res = await request(h.app).get("/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["strict-transport-security"]).toMatch(/max-age=\d{8}/);
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.headers["cache-control"]).toContain("no-store");
    expect(res.headers["permissions-policy"]).toContain("camera=()");
    expect(res.headers["x-request-id"]).toBeTruthy();
  });

  it("unknown routes return a generic JSON 404", async () => {
    const res = await request(h.app).get("/api/does-not-exist").set(await auth());
    expect(res.status).toBe(404);
    expect(res.headers["content-type"]).toContain("application/json");
  });

  it("the posture endpoint never contains secrets", async () => {
    const res = await request(h.app).get("/api/security/posture").set(await auth());
    expect(res.status).toBe(200);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain(SECRET);
    expect(res.body.controls.length).toBeGreaterThan(5);
  });
});

describe("upload hardening", () => {
  it("accepts a real PNG and re-encodes it", async () => {
    const res = await request(h.app).post("/api/detection/analyze").set(await auth()).attach("image", await png(), { filename: "a.png", contentType: "image/png" });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("model_not_connected");
    expect(res.body.detections).toEqual([]);
    expect(res.body.pipeline.reencodedAs).toBe("image/png");
    expect(res.body.image.width).toBe(40);
  });

  it("safety scan works on a JPEG and reports hazards list", async () => {
    const res = await request(h.app).post("/api/safety/scan").set(await auth()).attach("image", await jpegWithExif(), { filename: "a.jpg", contentType: "image/jpeg" });
    expect(res.status).toBe(200);
    expect(res.body.hazards).toEqual([]);
    expect(res.body.supports).toEqual(["fire", "knife"]);
  });

  it("rejects an HTML/script file renamed .jpg (magic bytes, not filename or Content-Type)", async () => {
    const res = await request(h.app).post("/api/detection/analyze").set(await auth()).attach("image", Buffer.from("<script>alert(1)</script>"), { filename: "x.jpg", contentType: "image/jpeg" });
    expect(res.status).toBe(415);
  });

  it("rejects an SVG (script-capable) even with an image content-type", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
    const res = await request(h.app).post("/api/safety/scan").set(await auth()).attach("image", svg, { filename: "x.png", contentType: "image/png" });
    expect(res.status).toBe(415);
  });

  it("rejects a polyglot: valid PNG header but corrupt body", async () => {
    const bad = Buffer.concat([(await png()).subarray(0, 40), Buffer.from("<?php system($_GET['c']); ?>")]);
    const res = await request(h.app).post("/api/detection/analyze").set(await auth()).attach("image", bad, { filename: "x.png", contentType: "image/png" });
    expect([415, 422]).toContain(res.status);
  });

  it("rejects files over 5 MB with 413", async () => {
    const res = await request(h.app).post("/api/detection/analyze").set(await auth()).attach("image", Buffer.alloc(5 * 1024 * 1024 + 1024, 1), { filename: "big.png", contentType: "image/png" });
    expect(res.status).toBe(413);
  });

  it("rejects a decompression bomb (huge pixel count, tiny file)", async () => {
    const bomb = await sharp({ create: { width: 6000, height: 6000, channels: 3, background: "#000" } }).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(5 * 1024 * 1024);
    const res = await request(h.app).post("/api/detection/analyze").set(await auth()).attach("image", bomb, { filename: "bomb.png", contentType: "image/png" });
    expect(res.status).toBe(422);
  });

  it("rejects extra files and a missing image", async () => {
    const two = await request(h.app).post("/api/detection/analyze").set(await auth())
      .attach("image", await png(), "a.png").attach("image", await png(), "b.png");
    expect(two.status).toBeGreaterThanOrEqual(400);
    const none = await request(h.app).post("/api/detection/analyze").set(await auth()).field("x", "y");
    expect(none.status).toBe(400);
  });

  it("strips EXIF metadata (GPS / author) from what the services receive", async () => {
    const original = await jpegWithExif();
    expect((await sharp(original).metadata()).exif).toBeDefined();
    const clean = await sanitizeImage(original);
    const meta = await sharp(clean.png).metadata();
    expect(meta.format).toBe("png");
    expect(meta.exif).toBeUndefined();
    expect(clean.png.toString("latin1")).not.toContain("SECRET-OWNER");
  });

  it("caps output dimensions", async () => {
    const wide = await sharp({ create: { width: 3000, height: 1000, channels: 3, background: "#fff" } }).png().toBuffer();
    const clean = await sanitizeImage(wide);
    const meta = await sharp(clean.png).metadata();
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBeLessThanOrEqual(1280);
  });
});

describe("rate limiting", () => {
  it("throttles uploads per user, and one user's limit does not affect another", async () => {
    const limited = await makeHarness({ RATE_LIMIT_UPLOAD: "3" });
    try {
      const t = `Bearer ${await limited.token(USER_A)}`;
      const body = await png();
      const codes: number[] = [];
      for (let i = 0; i < 5; i++) {
        codes.push((await request(limited.app).post("/api/detection/analyze").set("Authorization", t).attach("image", body, "a.png")).status);
      }
      expect(codes.slice(0, 3)).toEqual([200, 200, 200]);
      expect(codes.slice(3)).toEqual([429, 429]);
      const other = await request(limited.app).post("/api/detection/analyze").set("Authorization", `Bearer ${await limited.token(USER_B)}`).attach("image", body, "a.png");
      expect(other.status).toBe(200);
    } finally {
      await limited.close();
    }
  });

  it("applies a global per-IP limit, including to unauthenticated traffic", async () => {
    const limited = await makeHarness({ RATE_LIMIT_GLOBAL: "5" });
    try {
      const codes: number[] = [];
      for (let i = 0; i < 8; i++) codes.push((await request(limited.app).get("/api/me")).status);
      expect(codes.filter((c) => c === 429).length).toBeGreaterThanOrEqual(3);
      expect(codes[0]).toBe(401);
    } finally {
      await limited.close();
    }
  });
});

describe("service-to-service trust", () => {
  it("microservices refuse calls with no token, a forged token, a wrong-audience token, or an expired one", async () => {
    const nav = createNavigationApp(SECRET);
    const body = { from: { lat: 12.97, lng: 79.15 }, to: { lat: 12.98, lng: 79.16 } };
    expect((await request(nav).post("/route").send(body)).status).toBe(401);
    expect((await request(nav).post("/route").set("Authorization", "Bearer a.b.c").send(body)).status).toBe(401);

    const wrongSecret = await signInternalToken("x".repeat(40), "navigation", USER_A);
    expect((await request(nav).post("/route").set("Authorization", `Bearer ${wrongSecret}`).send(body)).status).toBe(401);

    const wrongAud = await signInternalToken(SECRET, "safety", USER_A);
    expect((await request(nav).post("/route").set("Authorization", `Bearer ${wrongAud}`).send(body)).status).toBe(401);

    const expired = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setIssuer("dd-gateway").setAudience("navigation").setSubject(USER_A)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 120).sign(new TextEncoder().encode(SECRET));
    expect((await request(nav).post("/route").set("Authorization", `Bearer ${expired}`).send(body)).status).toBe(401);

    const good = await signInternalToken(SECRET, "navigation", USER_A);
    expect((await verifyInternalToken(SECRET, "navigation", good)).userId).toBe(USER_A);
    expect((await request(nav).post("/route").set("Authorization", `Bearer ${good}`).send(body)).status).toBe(200);
  });

  it("a Supabase user token is not accepted by a microservice", async () => {
    const nav = createNavigationApp(SECRET);
    const res = await request(nav).post("/route").set("Authorization", `Bearer ${await h.token()}`).send({});
    expect(res.status).toBe(401);
  });
});

describe("navigation through gateway → real service", () => {
  it("computes a believable route (Vellore → Chennai ≈ 125 km, north-east)", async () => {
    const res = await request(h.app).post("/api/navigation/route").set(await auth())
      .send({ from: { lat: 12.9165, lng: 79.1325 }, to: { lat: 13.0827, lng: 80.2707 } });
    expect(res.status).toBe(200);
    expect(res.body.distanceMeters).toBeGreaterThan(115_000);
    expect(res.body.distanceMeters).toBeLessThan(135_000);
    expect(res.body.direction).toBe("East");
  });

  it.each([
    [{ from: { lat: 91, lng: 0 }, to: { lat: 0, lng: 0 } }],
    [{ from: { lat: "12; DROP", lng: 0 }, to: { lat: 0, lng: 0 } }],
    [{ from: { lat: 1, lng: 1 } }],
    [{ from: { lat: 1, lng: 1 }, to: { lat: 2, lng: 2 }, extra: true }],
  ])("rejects invalid coordinates %j", async (body) => {
    expect((await request(h.app).post("/api/navigation/route").set(await auth()).send(body)).status).toBe(400);
  });

  it("returns 502 (not a stack trace) when a service is down", async () => {
    const down = await makeHarness({ NAVIGATION_URL: "http://127.0.0.1:1" });
    try {
      const res = await request(down.app).post("/api/navigation/route").set(`Authorization`, `Bearer ${await down.token()}`)
        .send({ from: { lat: 1, lng: 1 }, to: { lat: 2, lng: 2 } });
      expect(res.status).toBe(502);
      expect(JSON.stringify(res.body)).not.toMatch(/ECONNREFUSED|127\.0\.0\.1|at /);
    } finally {
      await down.close();
    }
  });
});
