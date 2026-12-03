/**
 * "Remember me" for Supabase sessions.
 *
 * Supabase persists the session through a storage adapter. We route it to localStorage (survives a browser
 * restart) when the user ticks "Remember me", and to sessionStorage (gone when the tab closes) when they don't.
 */
export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const REMEMBER_KEY = "dd.remember";

export function createRememberStorage(local: KV, session: KV) {
  const remember = () => local.getItem(REMEMBER_KEY) !== "0";
  return {
    setRemember(value: boolean) {
      local.setItem(REMEMBER_KEY, value ? "1" : "0");
    },
    getRemember: remember,
    adapter: {
      getItem: (key: string) => session.getItem(key) ?? local.getItem(key),
      setItem: (key: string, value: string) => {
        const [target, other] = remember() ? [local, session] : [session, local];
        target.setItem(key, value);
        other.removeItem(key);
      },
      removeItem: (key: string) => {
        local.removeItem(key);
        session.removeItem(key);
      },
    },
  };
}
