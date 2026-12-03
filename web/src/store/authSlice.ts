import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type { Session } from "@supabase/supabase-js";
import { apiBase, rememberStorage, supabase, verifyPassword } from "../lib/supabase";
import { toast } from "./uiSlice";

export interface SessionInfo {
  userId: string;
  email: string;
  displayName: string | null;
  emailConfirmed: boolean;
  provider: string;
  /** Unix seconds when the current access token expires. */
  expiresAt: number;
  /** aal1 = password / OAuth only, aal2 = a second factor was verified in this session. */
  aal: "aal1" | "aal2";
}

export interface TotpFactor {
  id: string;
  friendlyName: string | null;
  status: "verified" | "unverified";
  createdAt: string;
}

export interface Enrollment {
  factorId: string;
  qrCode: string;
  secret: string;
}

interface AuthState {
  status: "loading" | "ready";
  session: SessionInfo | null;
  /** Signed in with a password but a TOTP code is still required. */
  mfaChallenge: { factorId: string } | null;
  /** The user arrived through a password-reset link and must choose a new password. */
  recovery: boolean;
  factors: TotpFactor[];
  enrollment: Enrollment | null;
  /** A password sign-in is in flight; the user isn't "in" until the 2FA decision is made. */
  signingIn: boolean;
}

const initialState: AuthState = { status: "loading", session: null, mfaChallenge: null, recovery: false, factors: [], enrollment: null, signingIn: false };

export class AuthError extends Error {}

const client = () => {
  if (!supabase) throw new AuthError("The app is not configured yet.");
  return supabase;
};

export function toSessionInfo(session: Session | null, aal: "aal1" | "aal2"): SessionInfo | null {
  if (!session) return null;
  const u = session.user;
  const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
  const name = typeof meta["display_name"] === "string" ? meta["display_name"] : typeof meta["full_name"] === "string" ? meta["full_name"] : null;
  return {
    userId: u.id,
    email: u.email ?? "",
    displayName: name,
    emailConfirmed: Boolean(u.email_confirmed_at),
    provider: String(u.app_metadata?.["provider"] ?? "email"),
    expiresAt: session.expires_at ?? 0,
    aal,
  };
}

/** Decodes the AAL claim from the access token (display only — the API re-verifies the signature). */
function aalFromToken(token: string): "aal1" | "aal2" {
  try {
    const part = token.split(".")[1] ?? "";
    const claims = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/"))) as { aal?: string };
    return claims.aal === "aal2" ? "aal2" : "aal1";
  } catch {
    return "aal1";
  }
}

/** Best-effort: records a security event in the audit log. Never blocks the user flow. */
export async function recordEvent(action: string, method?: string): Promise<void> {
  try {
    const { data } = await client().auth.getSession();
    if (!data.session) return;
    await fetch(`${apiBase}/api/audit/event`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify(method ? { action, method } : { action }),
    });
  } catch {
    /* audit is best-effort */
  }
}

const GENERIC_LOGIN_ERROR = "Incorrect email or password.";

function loginMessage(err: { code?: string; message: string; status?: number }): string {
  if (err.code === "email_not_confirmed") return "Please confirm your email first — check your inbox for the link.";
  if (err.status === 429 || err.code === "over_request_rate_limit") return "Too many attempts. Please wait a minute and try again.";
  if (err.code === "captcha_failed") return "Verification failed. Please try again.";
  return GENERIC_LOGIN_ERROR; // same text whether the email exists or not
}

export const loadFactors = createAsyncThunk("auth/loadFactors", async (): Promise<TotpFactor[]> => {
  const { data, error } = await client().auth.mfa.listFactors();
  if (error) throw new AuthError(error.message);
  return data.totp.map((f) => ({ id: f.id, friendlyName: f.friendly_name ?? null, status: f.status, createdAt: f.created_at }));
});

export interface Refreshed {
  info: SessionInfo | null;
  /** Set when the session is password-only (aal1) but the account has two-factor, so a code is still needed. */
  challenge: { factorId: string } | null;
}

export const refreshSession = createAsyncThunk("auth/refresh", async (session: Session | null, { dispatch }): Promise<Refreshed> => {
  if (!session) return { info: null, challenge: null };
  const aal = aalFromToken(session.access_token);
  const info = toSessionInfo(session, aal);
  const verified = session.user.factors?.find((f) => f.factor_type === "totp" && f.status === "verified");
  void dispatch(loadFactors());
  return { info, challenge: aal === "aal1" && verified ? { factorId: verified.id } : null };
});

export const initAuth = createAsyncThunk("auth/init", async (_: void, { dispatch }) => {
  const { data } = await client().auth.getSession();
  await dispatch(refreshSession(data.session));
  return true;
});

export const signInWithPassword = createAsyncThunk(
  "auth/signIn",
  async (a: { email: string; password: string; remember: boolean }, { dispatch, rejectWithValue }) => {
    rememberStorage.setRemember(a.remember);
    const { data, error } = await client().auth.signInWithPassword({ email: a.email, password: a.password });
    if (error) return rejectWithValue(loginMessage(error));

    // Decide the 2FA question before the UI is allowed to treat this session as signed in.
    const r = await dispatch(refreshSession(data.session));
    const challenge = refreshSession.fulfilled.match(r) ? r.payload.challenge : null;
    if (!challenge) {
      void recordEvent("login", "password");
      void dispatch(toast("success", "Welcome back."));
    }
    return true;
  },
);

export const verifyMfaLogin = createAsyncThunk("auth/verifyMfaLogin", async (a: { factorId: string; code: string }, { dispatch, rejectWithValue }) => {
  const { error } = await client().auth.mfa.challengeAndVerify({ factorId: a.factorId, code: a.code });
  if (error) return rejectWithValue("That code didn't work. Check your authenticator app and try again.");
  const { data } = await client().auth.getSession();
  await dispatch(refreshSession(data.session));
  void recordEvent("login", "mfa");
  return true;
});

export const signUp = createAsyncThunk(
  "auth/signUp",
  async (a: { email: string; password: string; displayName: string }, { rejectWithValue }) => {
    rememberStorage.setRemember(true);
    const { error } = await client().auth.signUp({
      email: a.email,
      password: a.password,
      options: { data: { display_name: a.displayName }, emailRedirectTo: `${window.location.origin}/login` },
    });
    if (error) {
      if (error.code === "weak_password") return rejectWithValue("That password was rejected as too weak or found in a data breach. Try a different one.");
      if (error.status === 429) return rejectWithValue("Too many attempts. Please wait a minute and try again.");
      // Do NOT reveal whether the address is already registered.
      if (error.code !== "user_already_exists") return rejectWithValue("We couldn't create the account. Please check your details and try again.");
    }
    return true; // identical outcome either way
  },
);

export type OAuthProvider = "google" | "github";

export const signInWithOAuth = createAsyncThunk("auth/oauth", async (a: { provider: OAuthProvider; remember: boolean }, { rejectWithValue }) => {
  rememberStorage.setRemember(a.remember);
  const { error } = await client().auth.signInWithOAuth({ provider: a.provider, options: { redirectTo: `${window.location.origin}/dashboard` } });
  if (error) return rejectWithValue("Couldn't start sign-in with that provider. Is it enabled in your Supabase project?");
  return true;
});

export const requestPasswordReset = createAsyncThunk("auth/forgot", async (email: string) => {
  // Always succeed from the user's point of view so the form can't be used to discover registered emails.
  await client().auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
  return true;
});

export const setNewPassword = createAsyncThunk("auth/setNewPassword", async (password: string, { dispatch, rejectWithValue }) => {
  const { error } = await client().auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return rejectWithValue("Choose a password you haven't used before.");
    if (error.code === "weak_password") return rejectWithValue("That password was rejected as too weak or found in a data breach.");
    return rejectWithValue("This reset link has expired. Request a new one.");
  }
  await client().auth.signOut({ scope: "others" }); // kill every other session
  void recordEvent("password_changed");
  void dispatch(toast("success", "Password updated."));
  return true;
});

export const changePassword = createAsyncThunk(
  "auth/changePassword",
  async (a: { current: string; next: string }, { getState, dispatch, rejectWithValue }) => {
    const email = (getState() as { auth: AuthState }).auth.session?.email;
    if (!email) return rejectWithValue("You are signed out.");
    // Re-authenticate: a stolen session alone can't change the password.
    if (!(await verifyPassword(email, a.current))) return rejectWithValue({ field: "current", message: "Your current password is incorrect." });
    const { error } = await client().auth.updateUser({ password: a.next });
    if (error) {
      if (error.code === "same_password") return rejectWithValue({ field: "next", message: "The new password must be different." });
      if (error.code === "weak_password") return rejectWithValue({ field: "next", message: "That password was rejected as too weak or found in a data breach." });
      return rejectWithValue({ field: "form", message: "Couldn't update the password. Please try again." });
    }
    await client().auth.signOut({ scope: "others" });
    void recordEvent("password_changed");
    void dispatch(toast("success", "Password changed. Other devices were signed out."));
    return true;
  },
);

export const signOut = createAsyncThunk("auth/signOut", async () => {
  await recordEvent("logout");
  await client().auth.signOut();
  return true;
});

export const enrollTotp = createAsyncThunk("auth/enrollTotp", async (_: void, { rejectWithValue }) => {
  const { data, error } = await client().auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}` });
  if (error) return rejectWithValue("Couldn't start two-factor setup. Is MFA enabled in your Supabase project?");
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret } satisfies Enrollment;
});

export const confirmTotp = createAsyncThunk("auth/confirmTotp", async (a: { factorId: string; code: string }, { dispatch, rejectWithValue }) => {
  const { error } = await client().auth.mfa.challengeAndVerify({ factorId: a.factorId, code: a.code });
  if (error) return rejectWithValue("That code didn't match. Try the next code from your app.");
  const { data } = await client().auth.getSession();
  await dispatch(refreshSession(data.session));
  void recordEvent("mfa_enabled");
  void dispatch(toast("success", "Two-factor authentication is on."));
  return true;
});

export const removeTotp = createAsyncThunk("auth/removeTotp", async (factorId: string, { dispatch, rejectWithValue }) => {
  const { error } = await client().auth.mfa.unenroll({ factorId });
  if (error) return rejectWithValue("Couldn't remove it. You may need to verify a code first (aal2).");
  void recordEvent("mfa_disabled");
  void dispatch(loadFactors());
  void dispatch(toast("info", "Two-factor authentication removed."));
  return true;
});

const slice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    recoveryStarted(state) {
      state.recovery = true;
    },
    recoveryFinished(state) {
      state.recovery = false;
    },
    signedOut(state) {
      state.session = null;
      state.mfaChallenge = null;
      state.factors = [];
      state.enrollment = null;
      state.recovery = false;
    },
    cancelEnrollment(state) {
      state.enrollment = null;
    },
    mfaCancelled(state) {
      state.mfaChallenge = null;
    },
  },
  extraReducers: (b) => {
    b.addCase(initAuth.fulfilled, (s) => {
      s.status = "ready";
    });
    b.addCase(initAuth.rejected, (s) => {
      s.status = "ready";
    });
    b.addCase(refreshSession.fulfilled, (s, a) => {
      s.session = a.payload.info;
      s.mfaChallenge = a.payload.challenge;
      if (!a.payload.info) s.factors = [];
    });
    b.addCase(loadFactors.fulfilled, (s, a) => {
      s.factors = a.payload;
    });
    b.addCase(signInWithPassword.pending, (s) => {
      s.signingIn = true;
    });
    b.addCase(signInWithPassword.fulfilled, (s) => {
      s.signingIn = false;
    });
    b.addCase(signInWithPassword.rejected, (s) => {
      s.signingIn = false;
    });
    b.addCase(verifyMfaLogin.fulfilled, (s) => {
      s.mfaChallenge = null;
    });
    b.addCase(setNewPassword.fulfilled, (s) => {
      s.recovery = false;
    });
    b.addCase(enrollTotp.fulfilled, (s, a) => {
      s.enrollment = a.payload;
    });
    b.addCase(confirmTotp.fulfilled, (s) => {
      s.enrollment = null;
    });
    b.addCase(signOut.fulfilled, (s) => {
      s.session = null;
      s.mfaChallenge = null;
      s.factors = [];
      s.recovery = false;
    });
  },
});

export const { recoveryStarted, recoveryFinished, signedOut, cancelEnrollment, mfaCancelled } = slice.actions;
export default slice.reducer;

/** True when the user is fully signed in (password/OAuth done and, if they have 2FA, the code verified). */
export const selectIsAuthed = (s: { auth: AuthState }) => s.auth.session !== null && s.auth.mfaChallenge === null && !s.auth.signingIn;
