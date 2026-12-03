import type { Config } from "./config.js";
import { HttpError } from "./http/errors.js";
import { signInternalToken, type ServiceName } from "./security/internalToken.js";

/** How the gateway talks to the microservices. Tests can swap in a fake. */
export interface ServiceClient {
  navigation(userId: string, body: unknown): Promise<Record<string, unknown>>;
  analyzeImage(service: "detection" | "safety", userId: string, png: Buffer): Promise<Record<string, unknown>>;
}

export class HttpServiceClient implements ServiceClient {
  constructor(private readonly cfg: Pick<Config, "INTERNAL_SERVICE_SECRET" | "NAVIGATION_URL" | "DETECTION_URL" | "SAFETY_URL" | "SERVICE_TIMEOUT_MS">) {}

  navigation(userId: string, body: unknown) {
    return this.call("navigation", userId, "route", "application/json", JSON.stringify(body));
  }

  analyzeImage(service: "detection" | "safety", userId: string, png: Buffer) {
    return this.call(service, userId, "analyze", "image/png", png);
  }

  private baseUrl(service: ServiceName): string {
    const map = { navigation: this.cfg.NAVIGATION_URL, detection: this.cfg.DETECTION_URL, safety: this.cfg.SAFETY_URL };
    return map[service].replace(/\/+$/, "");
  }

  private async call(
    service: ServiceName,
    userId: string,
    path: string,
    contentType: string,
    body: string | Buffer,
  ): Promise<Record<string, unknown>> {
    const token = await signInternalToken(this.cfg.INTERNAL_SERVICE_SECRET, service, userId);
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl(service)}/${path}`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": contentType },
        body: typeof body === "string" ? body : new Uint8Array(body),
        signal: AbortSignal.timeout(this.cfg.SERVICE_TIMEOUT_MS),
      });
    } catch (err) {
      const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      throw new HttpError(timedOut ? 504 : 502, timedOut ? "upstream_timeout" : "upstream_unavailable", "A backend service is unavailable");
    }
    if (!res.ok) throw new HttpError(res.status === 400 ? 400 : 502, "upstream_error", "A backend service rejected the request");
    return (await res.json()) as Record<string, unknown>;
  }
}
