export interface Strength {
  score: 0 | 1 | 2 | 3 | 4;
  label: "Too weak" | "Weak" | "Fair" | "Good" | "Strong";
  hints: string[];
}

const COMMON = [
  "password", "passw0rd", "qwerty", "letmein", "welcome", "admin", "iloveyou", "monkey", "dragon", "football",
  "abc123", "123456", "111111", "000000", "login", "master", "shadow", "sunshine", "princess", "divyadrushti",
];
const SEQUENCES = ["0123456789", "abcdefghijklmnopqrstuvwxyz", "qwertyuiop", "asdfghjkl", "zxcvbnm"];

function hasSequence(p: string): boolean {
  const s = p.toLowerCase();
  return SEQUENCES.some((seq) => {
    for (let i = 0; i + 4 <= seq.length; i++) {
      const chunk = seq.slice(i, i + 4);
      if (s.includes(chunk) || s.includes([...chunk].reverse().join(""))) return true;
    }
    return false;
  });
}

/** Lightweight, dependency-free heuristic. It guides the user; the real defence is Supabase's own policy + leaked-password checks. */
export function assessPassword(password: string, context: string[] = []): Strength {
  const hints: string[] = [];
  const lower = password.toLowerCase();
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  const unique = new Set(password).size;

  let points = 0;
  if (password.length >= 10) points++;
  if (password.length >= 14) points++;
  if (password.length >= 18) points++;
  if (classes >= 3) points++;
  if (unique >= Math.min(10, password.length * 0.6)) points++;

  let penalty = 0;
  let cap = 4;
  if (COMMON.some((w) => lower.includes(w))) {
    penalty += 2;
    cap = Math.min(cap, 1);
    hints.push("Avoid common words and passwords");
  }
  if (hasSequence(password)) {
    penalty += 1;
    hints.push("Avoid runs like 1234 or qwer");
  }
  if (/(.)\1{2,}/.test(password)) {
    penalty += 1;
    hints.push("Avoid repeating the same character");
  }
  const personal = context.map((c) => c.toLowerCase().split("@")[0] ?? "").filter((c) => c.length >= 3);
  if (personal.some((c) => lower.includes(c))) {
    penalty += 2;
    cap = Math.min(cap, 2);
    hints.push("Don't include your name or email");
  }

  if (password.length < 10) hints.unshift("Use at least 10 characters");
  else if (password.length < 14) hints.push("Longer is stronger — try a passphrase of 14+ characters");
  if (classes < 3) hints.push("Mix upper and lower case, numbers and symbols");

  const raw = password.length === 0 ? 0 : Math.max(0, points - penalty);
  const score = Math.min(cap, raw) as Strength["score"];
  const label = (["Too weak", "Weak", "Fair", "Good", "Strong"] as const)[score];
  return { score, label, hints: password.length === 0 ? [] : hints.slice(0, 3) };
}

export const MIN_PASSWORD_LENGTH = 10;
/** Supabase hashes with bcrypt, which only uses the first 72 bytes. */
export const MAX_PASSWORD_LENGTH = 72;
