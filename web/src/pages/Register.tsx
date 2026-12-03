import { Lock, Mail, MailCheck, User } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { z } from "zod";
import { AuthShell } from "../components/AuthShell";
import { OAuthButtons } from "../components/OAuthButtons";
import { Banner, Button, Field, StrengthMeter } from "../components/ui";
import { check, displayName, email as emailSchema, newPassword } from "../lib/validators";
import { useAppDispatch } from "../store";
import { signUp } from "../store/authSlice";

type F = "displayName" | "email" | "password" | "confirm";

export default function Register() {
  const dispatch = useAppDispatch();
  const [form, setForm] = useState({ displayName: "", email: "", password: "", confirm: "" });
  const [errors, setErrors] = useState<Partial<Record<F, string>>>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const set = (k: F) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(undefined);
    const schema = z
      .object({ displayName, email: emailSchema, password: newPassword(() => [form.email, form.displayName]), confirm: z.string() })
      .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" });
    const v = check<F>(schema, form);
    if (!v.ok) return setErrors(v.errors);
    setErrors({});
    setBusy(true);
    const r = await dispatch(signUp({ email: String(v.data["email"]), password: form.password, displayName: String(v.data["displayName"]) }));
    setBusy(false);
    if (signUp.rejected.match(r)) setFormError(String(r.payload ?? "Couldn't create the account."));
    else setDone(String(v.data["email"]));
  };

  if (done) {
    return (
      <AuthShell title="Check your email" footer={<Link to="/login">Back to sign in</Link>}>
        <div className="done-panel">
          <span className="done-icon"><MailCheck size={30} /></span>
          <p>If <b>{done}</b> can be registered, a confirmation link is on its way. Open it to activate your account, then sign in.</p>
          <p className="muted small">Nothing arrived after a few minutes? Check spam, or try signing in. If you already have an account, use "Forgot password".</p>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Create your account" subtitle="It takes under a minute." footer={<>Already registered? <Link to="/login">Sign in</Link></>}>
      <OAuthButtons remember />
      <form onSubmit={submit} noValidate className="stack">
        {formError && <Banner kind="error">{formError}</Banner>}
        <Field label="Full name" autoComplete="name" placeholder="Your name" icon={<User size={17} />} value={form.displayName} onChange={set("displayName")} error={errors.displayName} />
        <Field label="Email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" icon={<Mail size={17} />} value={form.email} onChange={set("email")} error={errors.email} />
        <div>
          <Field label="Password" type="password" autoComplete="new-password" placeholder="At least 10 characters" icon={<Lock size={17} />} value={form.password} onChange={set("password")} error={errors.password} />
          <StrengthMeter password={form.password} context={[form.email, form.displayName]} />
        </div>
        <Field label="Confirm password" type="password" autoComplete="new-password" placeholder="Repeat the password" icon={<Lock size={17} />} value={form.confirm} onChange={set("confirm")} error={errors.confirm} />
        <Button type="submit" block loading={busy}>Create account</Button>
      </form>
    </AuthShell>
  );
}
