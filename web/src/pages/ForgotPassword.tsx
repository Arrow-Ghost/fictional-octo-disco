import { Mail, MailCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { z } from "zod";
import { AuthShell } from "../components/AuthShell";
import { Button, Field } from "../components/ui";
import { check, email as emailSchema } from "../lib/validators";
import { useAppDispatch } from "../store";
import { requestPasswordReset } from "../store/authSlice";

export default function ForgotPassword() {
  const dispatch = useAppDispatch();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = check<"email">(z.object({ email: emailSchema }), { email });
    if (!v.ok) return setError(v.errors.email);
    setError(undefined);
    setBusy(true);
    await dispatch(requestPasswordReset(String(v.data["email"])));
    setBusy(false);
    setSent(true);
  };

  if (sent) {
    return (
      <AuthShell title="Check your email" footer={<Link to="/login">Back to sign in</Link>}>
        <div className="done-panel">
          <span className="done-icon"><MailCheck size={30} /></span>
          <p>If an account exists for <b>{email}</b>, we've sent a link to reset the password. It expires in one hour.</p>
          <p className="muted small">The link opens this app so you can choose a new password.</p>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Forgot your password?" subtitle="Enter your email and we'll send a reset link." footer={<Link to="/login">Back to sign in</Link>}>
      <form onSubmit={submit} noValidate className="stack">
        <Field label="Email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" icon={<Mail size={17} />} value={email} onChange={(e) => setEmail(e.target.value)} error={error} autoFocus />
        <Button type="submit" block loading={busy}>Send reset link</Button>
      </form>
    </AuthShell>
  );
}
