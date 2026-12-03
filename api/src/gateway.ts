import "dotenv/config";
import { createApp } from "./app.js";
import { loadConfig, supabaseIssuer } from "./config.js";
import { logger } from "./logger.js";
import { MemoryRepo } from "./repo/memory.js";
import type { Repo } from "./repo/types.js";
import { createSupabaseKeyResolver, createTokenVerifier } from "./security/jwt.js";
import { createSupabaseMfaLookup } from "./security/mfa.js";
import { HttpServiceClient } from "./serviceClient.js";

const config = loadConfig();

let repo: Repo;
if (config.DD_REPO === "memory") {
  logger.warn("DD_REPO=memory: using the in-memory demo store. Data is lost on restart.");
  repo = new MemoryRepo();
} else {
  const { createPrismaRepo } = await import("./repo/prisma.js");
  repo = createPrismaRepo(config.DATABASE_URL!);
}

const { getKey, algorithms } = createSupabaseKeyResolver({
  supabaseUrl: config.SUPABASE_URL,
  legacySecret: config.SUPABASE_JWT_SECRET,
});
const verify = createTokenVerifier({
  issuer: supabaseIssuer(config),
  audience: config.SUPABASE_JWT_AUDIENCE,
  getKey,
  algorithms,
});

const mfaLookup = config.ENFORCE_MFA ? createSupabaseMfaLookup(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY!) : undefined;
if (!mfaLookup) logger.warn("ENFORCE_MFA is off: password-only tokens are accepted even for accounts with two-factor enrolled.");
const app = createApp({ config, repo, verify, services: new HttpServiceClient(config), jwtAlgorithms: algorithms, ...(mfaLookup ? { mfaLookup } : {}) });
const server = app.listen(config.PORT, () => logger.info({ port: config.PORT, env: config.NODE_ENV }, "gateway listening"));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(async () => {
      await repo.close?.();
      process.exit(0);
    });
  });
}
