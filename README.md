# DivyaDrushti

Secure assistive-vision platform: **React + TypeScript + Redux Toolkit** front end, **Node + Express** API gateway, three **microservices** (navigation, detection, safety), **Prisma** data model on **Postgres + pgvector**, and **Supabase** for authentication (JWT, OAuth, login, registration, forgot / change password, remember me, optional 2FA).

```
Browser (React) ──PKCE──▶ Supabase Auth            issues short-lived JWTs
     │
     └─ Bearer JWT ─▶ Express gateway :4000        verifies JWT (JWKS), validates, rate-limits, sanitises uploads
                         │  60-second internal token (per service, per user)
                         ├─▶ navigation :4101
                         ├─▶ detection  :4102
                         └─▶ safety     :4103
                         │
                         └─▶ Prisma ─▶ Postgres (+ pgvector) on Supabase
```

## 1. Supabase setup (about 10 minutes)

1. Create a project at supabase.com.
2. **Authentication → URL Configuration**
   - Site URL: `http://localhost:5173`
   - Redirect URLs: `http://localhost:5173/**` (add your production URL later; never use a wildcard domain)
3. **Authentication → Sign In / Providers**
   - Email: on. Turn **Confirm email** on. Set a minimum password length of 10 or more, and turn on leaked-password protection if your plan has it.
   - Google / GitHub (optional): create an OAuth app with each provider, paste the client id and secret into Supabase, and set the provider's callback to the URL Supabase shows you.
4. **Authentication → Multi-Factor**: enable **TOTP**.
5. **Authentication → Attack Protection**: enable CAPTCHA (Turnstile or hCaptcha) for production.
6. **Project Settings → JWT Keys**: use the **asymmetric (ES256/RS256) signing keys**. The gateway verifies tokens against the public JWKS, so it holds no shared secret.
7. **Project Settings → API**: copy the **Project URL** and the **publishable key**.
   The `service_role` / secret key is **not needed anywhere in this project**. Don't paste it into any file.

## 2. Configure

```bash
cp api/.env.example api/.env      # SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, DATABASE_URL, DIRECT_URL, INTERNAL_SERVICE_SECRET
cp web/.env.example web/.env      # VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, VITE_API_URL
```

Generate the internal secret:
`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`

**Database.** From Supabase → Project Settings → Database copy the pooled connection string into `DATABASE_URL` and the direct one into `DIRECT_URL`, then:

```bash
npm run install:all
npm run db:deploy        # creates the tables, the pgvector extension and the row-level-security rules
```

Want to try the UI before the database is ready? Set `DD_REPO=memory` in `api/.env`. It uses an in-memory store and is refused when `NODE_ENV=production`.

> If you enabled the `vector` extension from the Supabase dashboard it may live in the `extensions` schema. In that case run `ALTER EXTENSION vector SET SCHEMA public;` once before `db:deploy`.

## 3. Run

```bash
npm install          # root: installs the dev runner
npm run dev          # gateway + 3 services + web on http://localhost:5173
```

Or run them separately: `npm run dev:api` and `npm run dev:web`.

## 4. Test

```bash
npm run typecheck
npm test             # 90 API tests (attacks, JWT, 2FA, uploads, rate limits, config) + 30 web tests
```

## What's in the UI

| Page | What it does |
| --- | --- |
| Login / Register / Forgot / Reset | Supabase email+password, Google and GitHub OAuth (PKCE), email confirmation, remember me, uniform error messages, strength meter, 2FA code step |
| Dashboard | Security score computed from the real account state, live token countdown, gateway status, recent activity |
| Navigation | Distance, heading and walking time from the navigation microservice (real haversine maths) |
| Detection / Safety | Secure upload pipeline into the detection and safety services |
| Security center | Change password (re-authenticates first), authenticator-app 2FA, profile, audit log, live list of active protections |

## Honest limitations

- **Detection and safety models are not included.** The pipeline (validation, sanitising, internal auth, service call) is real and tested, but the services return `model_not_connected` with empty results. Plug your model in at the marked line in `api/src/services/imageService.ts`. The UI never invents detections.
- **Prisma against a real Postgres was not run here.** The repository code type-checks against the generated client and the SQL-injection tests run on the in-memory repo. Please run `db:deploy` and one login against your Supabase project and tell me if anything fails.
- **Supabase calls were tested against a local stand-in**, not your real project. The flows follow the documented supabase-js behaviour, but OAuth provider set-up and email delivery can only be verified on your project.
- **Face embeddings** (`/api/faces`) are stored and searched with pgvector (512 dimensions) through the API, but there is no face model and no UI for them yet.
- The rate limiter is per-process. With more than one gateway instance, give it a shared (Redis) store.

See [SECURITY.md](SECURITY.md) for the threat-by-threat breakdown.
