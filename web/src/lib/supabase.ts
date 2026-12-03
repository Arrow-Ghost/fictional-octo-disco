import { createClient } from "@supabase/supabase-js";
import { envResult } from "../env";
import { createRememberStorage } from "./storage";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

const safe = (get: () => Storage) => {
  try {
    const s = get();
    s.getItem("dd.probe");
    return s;
  } catch {
    return memory(); // storage blocked (private mode / policy): session lives in memory only
  }
};

export const rememberStorage = createRememberStorage(safe(() => window.localStorage), safe(() => window.sessionStorage));

export const supabase = envResult.ok
  ? createClient(envResult.env.VITE_SUPABASE_URL, envResult.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        flowType: "pkce", // OAuth returns a one-time code, not tokens in the URL
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
        storage: rememberStorage.adapter,
      },
    })
  : null;

export const apiBase = envResult.ok ? envResult.env.VITE_API_URL : "";

/**
 * Checks a password without touching the real session: it signs in on a throwaway client that persists nothing,
 * then revokes that extra session. (Signing in on the main client would replace a two-factor session with a
 * password-only one.)
 */
export async function verifyPassword(email: string, password: string): Promise<boolean> {
  if (!envResult.ok) return false;
  const scratch = createClient(envResult.env.VITE_SUPABASE_URL, envResult.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storage: memory(), storageKey: "dd-password-check" },
  });
  const { error } = await scratch.auth.signInWithPassword({ email, password });
  if (error) return false;
  await scratch.auth.signOut({ scope: "local" });
  return true;
}
