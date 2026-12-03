import "dotenv/config";
import { z } from "zod";
import { logger } from "../logger.js";
import { createImageServiceApp } from "./imageService.js";
import { createNavigationApp } from "./navigation.js";

const env = z
  .object({
    INTERNAL_SERVICE_SECRET: z.string().min(32, "INTERNAL_SERVICE_SECRET must be at least 32 characters"),
    NAVIGATION_PORT: z.coerce.number().int().default(4101),
    DETECTION_PORT: z.coerce.number().int().default(4102),
    SAFETY_PORT: z.coerce.number().int().default(4103),
    SERVICE_HOST: z.string().default("127.0.0.1"),
  })
  .parse(process.env);

const name = process.argv[2];
const secret = env.INTERNAL_SERVICE_SECRET;

const table = {
  navigation: { app: () => createNavigationApp(secret), port: env.NAVIGATION_PORT },
  detection: { app: () => createImageServiceApp("detection", secret), port: env.DETECTION_PORT },
  safety: { app: () => createImageServiceApp("safety", secret), port: env.SAFETY_PORT },
} as const;

if (name !== "navigation" && name !== "detection" && name !== "safety") {
  console.error("Usage: tsx src/services/main.ts <navigation|detection|safety>");
  process.exit(1);
}

const { app, port } = table[name];
// Bound to a private address by default: only the gateway on the same host can reach it.
const server = app().listen(port, env.SERVICE_HOST, () => logger.info({ service: name, port, host: env.SERVICE_HOST }, "service listening"));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
