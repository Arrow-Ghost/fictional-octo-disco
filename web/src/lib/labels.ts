export const ACTION_LABELS: Record<string, string> = {
  login: "Signed in",
  logout: "Signed out",
  password_changed: "Password changed",
  mfa_enabled: "Two-factor turned on",
  mfa_disabled: "Two-factor turned off",
  profile_updated: "Profile updated",
  detection_run: "Detection image analysed",
  safety_run: "Safety scan run",
};

export const label = (action: string) => ACTION_LABELS[action] ?? action.replace(/_/g, " ");

/** Short, human description of a browser from its User-Agent (never rendered as HTML). */
export function describeAgent(ua: string | null): string {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}
