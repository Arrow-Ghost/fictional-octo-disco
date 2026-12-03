# Security model

Test names refer to `api/tests/attacks.test.ts` (API) and `web/tests/lib.test.ts` (web). A browser end-to-end run against the real gateway and services is described at the end.

## Threat → control

| Threat | Control | Where | Proven by |
| --- | --- | --- | --- |
| **SQL injection** | Prisma parameterised queries; the few raw queries use tagged templates (never `$queryRawUnsafe`); the pgvector value is a bound parameter validated as finite numbers; ids are UUID-checked; names are allow-listed; RLS denies the public data API | `repo/prisma.ts`, `repo/vector.ts`, `security/validation.ts`, migration | "SQL injection payloads" (7 payloads on body, path, query, vector) |
| **XSS (stored / reflected / DOM)** | Input allow-list rejects `<`, `>`, quotes and scripts before storage; React escapes output; no `dangerouslySetInnerHTML`; strict CSP with no inline script or eval; API errors never echo input; JSON-only API with `nosniff` | `validation.ts`, `web/vite.config.ts`, `headers.ts` | "XSS payloads", CSP tests, browser run (no `alert`, no CSP violations) |
| **Forged / stolen / replayed tokens** | JWT checked against Supabase's public keys: algorithm pinned, issuer, audience, expiry, `sub` must be a UUID, role must be `authenticated`; `alg:none` and HS256-confusion rejected; token accepted only in the `Authorization` header | `security/jwt.ts` | "authentication / JWT" (expired, wrong iss/aud, foreign key, none, tampered, confusion, malformed, query/cookie) |
| **Password-only access to a 2FA account** | Gateway asks Supabase (with the user's own token) whether a factor is enrolled and refuses `aal1` tokens with 403; fails closed with 503 | `security/mfa.ts` | "two-factor enforcement" and the browser run (direct API call with an `aal1` token → 403) |
| **Account enumeration** | Same message for wrong password and unknown email; registration and reset always show the same neutral screen | `authSlice.ts` | Browser run |
| **Credential stuffing / brute force** | Supabase rate limits + CAPTCHA (enable it); gateway per-IP limit | `rateLimit.ts` | "rate limiting" |
| **Weak or reused passwords** | 10+ characters, strength rules that cap passwords containing your name or common words, re-authentication before change, other sessions revoked after a change | `passwordStrength.ts`, `authSlice.ts` | Web tests, browser run |
| **Broken access control / IDOR** | The user id always comes from the verified token; deletes are owner-scoped, so another user's id looks like a missing one (404) | `routes/faces.ts`, `repo/*` | "IDOR" |
| **Mass assignment / prototype pollution** | Strict schemas reject unknown keys, including a raw `__proto__` | `validation.ts` | "mass assignment" |
| **Malicious uploads** | Magic-byte type check (not filename or Content-Type), allow-list JPEG/PNG/WebP (SVG refused), 5 MB cap, pixel cap against decompression bombs, re-encode to PNG (strips EXIF/GPS and any appended payload), one file per request | `upload.ts` | "upload hardening" |
| **Direct calls to microservices** | Services bind to 127.0.0.1 and require a 60-second HS256 token bound to one service and one user; Supabase user tokens are not accepted | `internalToken.ts`, `services/common.ts` | "service-to-service trust" |
| **CSRF / cross-origin abuse** | Bearer-header auth (no ambient cookies); exact-origin CORS allow-list that returns 403 | `app.ts` | "CORS" |
| **Information leakage** | Generic errors with a request id, no stack or SQL in responses, secrets redacted from logs, `X-Powered-By` removed, the browser refuses to start with a `service_role` / `sb_secret_` key in its config | `errors.ts`, `logger.ts`, `web/src/env.ts` | "security headers", env tests |
| **Misconfiguration** | Config validation refuses wildcard CORS, memory store and short secrets in production | `config.ts` | `config.test.ts` |
| **DoS by large bodies** | 32 KB JSON limit, upload limits, request timeouts to services | `app.ts`, `serviceClient.ts` | 413 tests |

## Residual risks (please read)

1. **Tokens live in browser storage.** That is the supabase-js default. XSS would expose them, which is why the CSP is strict, tokens are short-lived and "Remember me" off keeps them in `sessionStorage`. For a stricter model, move to a backend-for-frontend with HttpOnly cookies.
2. **2FA enforcement uses a 60-second cache** per session. A user who enrols 2FA on another device can keep using an old password-only session for up to a minute.
3. **Rate limiting is in-memory** (per process) and keyed by IP. Behind a proxy set `TRUST_PROXY` correctly or every client shares one IP.
4. **CSP via `<meta>` cannot set `frame-ancestors`.** The build also writes `dist/_headers` (Netlify / Cloudflare Pages format) and `vite preview` sends real headers. If you host elsewhere, copy those headers into your server config.
5. **Supabase settings are on you:** confirm-email, CAPTCHA, redirect allow-list and leaked-password protection are dashboard toggles that code cannot enforce.
6. **Dependencies.** Run `npm audit` in `api/` and `web/` before each release.
7. **Scope of testing.** The attack tests are written by the same author as the code. They are regression guards, not a replacement for an independent review. If you point scanners or attack tools at this app, do it only on your own local or staging copy and with your lead's approval.

## Browser end-to-end run

Against the real gateway, services and the production build (with a local Supabase stand-in), 29 checks passed, including: login, uniform errors, 2FA enrolment and login, skipping the 2FA step (UI and direct API call), change password with re-authentication, remember-me storage placement, protected-route redirects, upload of a script disguised as `.jpg`, an XSS payload in the profile form, mobile overflow, no `alert()` dialogs, and no CSP violations in the console.
