import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

/** Builds the Content-Security-Policy from the configured Supabase + API origins. */
export function buildCsp(env: { supabase?: string; api?: string }): string {
  const origin = (u?: string) => {
    try {
      return u ? new URL(u).origin : "";
    } catch {
      return "";
    }
  };
  const connect = ["'self'", origin(env.supabase), origin(env.api)].filter(Boolean);
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${connect.join(" ")}`,
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'",
    "manifest-src 'self'",
  ].join("; ");
}

const HEADERS = (csp: string): Record<string, string> => ({
  "Content-Security-Policy": `${csp}; frame-ancestors 'none'`,
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(self), payment=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "X-Frame-Options": "DENY",
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const csp = buildCsp({ supabase: env["VITE_SUPABASE_URL"], api: env["VITE_API_URL"] ?? "http://localhost:4000" });

  const cspPlugin: Plugin = {
    name: "dd-csp",
    // In the dev server React Refresh needs inline scripts, so the CSP is applied to builds and `vite preview` only.
    transformIndexHtml(html, ctx) {
      if (ctx.server) return html;
      return html.replace("<!--CSP-->", `<meta http-equiv="Content-Security-Policy" content="${csp}" />`);
    },
    generateBundle() {
      // Static hosts (Netlify / Cloudflare Pages) read this file to send real headers, including frame-ancestors.
      const lines = Object.entries(HEADERS(csp)).map(([k, v]) => `  ${k}: ${v}`);
      this.emitFile({ type: "asset", fileName: "_headers", source: `/*\n${lines.join("\n")}\n` });
    },
  };

  return {
    plugins: [react(), cspPlugin],
    server: { port: 5173, strictPort: true },
    preview: { port: 5173, strictPort: true, headers: HEADERS(csp) },
    build: { sourcemap: false, target: "es2022" },
    test: { include: ["tests/**/*.test.ts"] },
  };
});
