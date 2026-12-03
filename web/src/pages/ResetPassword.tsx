import { Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { AuthShell } from "../components/AuthShell";
import { Banner, Button, Field, StrengthMeter } from "../components/ui";
import { check, newPassword } from "../lib/validators";
import { useAppDispatch, useAppSelector } from "../store";
import { setNewPassword } from "../store/authSlice";
import { Spinner } from "../components/ui";

export default function ResetPassword() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { status, recovery, session } = useAppSelector((s) => s.auth);
  const [form, setForm] = useState({ password: "", confirm: "" });
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (status === "loading") return <Spinner />;

  // Only a session created by a reset link may skip the "current password" step.
  if (!recovery) {
    return (
      <AuthShell title="Link expired or invalid" footer={<Link to="/login">Back to sign in</Link>}>
        <Banner kind="info">Password reset links work once and expire after an hour. Request a fresh one.</Banner>
        <div className="spacer" />
        <Link className="btn btn-primary btn-block" to="/forgot-password">Send a new link</Link>
      </AuthShell>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const schema = z
      .object({ password: newPassword(() => [session?.email ?? ""]), confirm: z.string() })
      .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" });
    const v = check<"password" | "confirm">(schema, form);
    if (!v.ok) return setErrors(v.errors);
    setErrors({});
    setFormError(undefined);
    setBusy(true);
    const r = await dispatch(setNewPassword(form.password));
    setBusy(false);
    if (setNewPassword.rejected.match(r)) setFormError(String(r.payload ?? "Couldn't update the password."));
    else navigate("/dashboard", { replace: true });
  };

  return (
    <AuthShell title="Choose a new password" subtitle="You'll be signed out of your other devices.">
      <form onSubmit={submit} noValidate className="stack">
        {formError && <Banner kind="error">{formError}</Banner>}
        <div>
          <Field label="New password" type="password" autoComplete="new-password" icon={<Lock size={17} />} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={errors.password} autoFocus />
          <StrengthMeter password={form.password} context={[session?.email ?? ""]} />
        </div>
        <Field label="Confirm new password" type="password" autoComplete="new-password" icon={<Lock size={17} />} value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} error={errors.confirm} />
        <Button type="submit" block loading={busy}>Update password</Button>
      </form>
    </AuthShell>
  );
}
