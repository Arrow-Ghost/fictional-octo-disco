import { Lock, Mail, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { AuthShell } from "../components/AuthShell";
import { OAuthButtons } from "../components/OAuthButtons";
import { Banner, Button, Field } from "../components/ui";
import { check, email as emailSchema, totpCode } from "../lib/validators";
import { z } from "zod";
import { useAppDispatch, useAppSelector } from "../store";
import { mfaCancelled, signInWithPassword, signOut, verifyMfaLogin } from "../store/authSlice";

function MfaStep({ factorId }: { factorId: string }) {
  const dispatch = useAppDispatch();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = check<"code">(z.object({ code: totpCode }), { code });
    if (!v.ok) return setError(v.errors.code);
    setBusy(true);
    setError(undefined);
    const r = await dispatch(verifyMfaLogin({ factorId, code }));
    setBusy(false);
    if (verifyMfaLogin.rejected.match(r)) {
      setError(String(r.payload ?? "That code didn't work."));
      setCode("");
    }
  };

  return (
    <AuthShell title="Two-step verification" subtitle="Open your authenticator app and enter the 6-digit code.">
      <form onSubmit={submit} noValidate className="stack">
        <Field
          label="Authentication code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="123456"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          error={error}
          icon={<ShieldCheck size={17} />}
          autoFocus
          className="otp"
        />
        <Button type="submit" block loading={busy}>Verify and continue</Button>
        <button type="button" className="link-btn" onClick={() => { dispatch(mfaCancelled()); void dispatch(signOut()); }}>
          Use a different account
        </button>
      </form>
    </AuthShell>
  );
}

export default function Login() {
  const dispatch = useAppDispatch();
  const mfa = useAppSelector((s) => s.auth.mfaChallenge);
  const [form, setForm] = useState({ email: "", password: "" });
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (mfa) return <MfaStep factorId={mfa.factorId} />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(undefined);
    const v = check<"email" | "password">(z.object({ email: emailSchema, password: z.string().min(1, "Enter your password").max(200) }), form);
    if (!v.ok) return setErrors(v.errors);
    setErrors({});
    setBusy(true);
    const r = await dispatch(signInWithPassword({ email: String(v.data["email"]), password: form.password, remember }));
    setBusy(false);
    if (signInWithPassword.rejected.match(r)) setFormError(String(r.payload ?? "Couldn't sign in."));
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to your DivyaDrushti account."
      footer={<>New here? <Link to="/register">Create an account</Link></>}
    >
      <OAuthButtons remember={remember} />
      <form onSubmit={submit} noValidate className="stack">
        {formError && <Banner kind="error">{formError}</Banner>}
        <Field label="Email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" icon={<Mail size={17} />}
          value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={errors.email} />
        <Field label="Password" type="password" autoComplete="current-password" placeholder="Your password" icon={<Lock size={17} />}
          value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={errors.password} />
        <div className="row between">
          <label className="check">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <span>Remember me</span>
          </label>
          <Link to="/forgot-password" className="small">Forgot password?</Link>
        </div>
        <Button type="submit" block loading={busy}>Sign in</Button>
        <p className="hint-line">{remember ? "You'll stay signed in on this device." : "You'll be signed out when you close this tab."}</p>
      </form>
    </AuthShell>
  );
}
