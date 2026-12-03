import { CheckCircle2, Fingerprint, History, KeyRound, ShieldCheck, Smartphone, User } from "lucide-react";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { PageHeader } from "../components/Layout";
import { Banner, Button, Card, Field, StrengthMeter } from "../components/ui";
import { errorMessage, useGetAuditQuery, useGetMeQuery, useGetPostureQuery, usePatchMeMutation } from "../lib/api";
import { describeAgent, label } from "../lib/labels";
import { check, displayName, newPassword, totpCode } from "../lib/validators";
import { useAppDispatch, useAppSelector } from "../store";
import { cancelEnrollment, changePassword, confirmTotp, enrollTotp, removeTotp } from "../store/authSlice";
import { toast } from "../store/uiSlice";

function ProfileCard() {
  const dispatch = useAppDispatch();
  const me = useGetMeQuery();
  const [patch, { isLoading }] = usePatchMeMutation();
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const value = name ?? me.data?.profile.displayName ?? "";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = check<"displayName">(z.object({ displayName }), { displayName: value });
    if (!v.ok) return setError(v.errors.displayName);
    setError(undefined);
    const r = await patch({ displayName: String(v.data["displayName"]) });
    if ("error" in r) setError(errorMessage(r.error));
    else {
      dispatch(toast("success", "Profile saved."));
      setName(null);
    }
  };

  return (
    <Card title="Profile" subtitle="Stored in your database, validated against an allow-list" action={<User size={20} className="muted" />}>
      <form onSubmit={submit} noValidate className="stack">
        <Field label="Display name" value={value} onChange={(e) => setName(e.target.value)} error={error} placeholder="Your name" />
        <Button type="submit" loading={isLoading}>Save</Button>
      </form>
    </Card>
  );
}

function PasswordCard() {
  const dispatch = useAppDispatch();
  const email = useAppSelector((s) => s.auth.session?.email ?? "");
  const provider = useAppSelector((s) => s.auth.session?.provider ?? "email");
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [errors, setErrors] = useState<Partial<Record<"current" | "next" | "confirm" | "form", string>>>({});
  const [busy, setBusy] = useState(false);

  if (provider !== "email") {
    return (
      <Card title="Password" action={<KeyRound size={20} className="muted" />}>
        <p className="muted">You sign in with <b className="cap">{provider}</b>, so there's no password to change here.</p>
      </Card>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const schema = z
      .object({ current: z.string().min(1, "Enter your current password"), next: newPassword(() => [email]), confirm: z.string() })
      .refine((v) => v.next === v.confirm, { path: ["confirm"], message: "Passwords don't match" })
      .refine((v) => v.next !== v.current, { path: ["next"], message: "The new password must be different" });
    const v = check<"current" | "next" | "confirm">(schema, form);
    if (!v.ok) return setErrors(v.errors);
    setErrors({});
    setBusy(true);
    const r = await dispatch(changePassword({ current: form.current, next: form.next }));
    setBusy(false);
    if (changePassword.rejected.match(r)) {
      const p = r.payload as { field?: "current" | "next" | "form"; message?: string } | string | undefined;
      if (typeof p === "object" && p?.field) setErrors({ [p.field]: p.message });
      else setErrors({ form: String(p ?? "Couldn't change the password.") });
    } else setForm({ current: "", next: "", confirm: "" });
  };

  return (
    <Card title="Change password" subtitle="We'll ask for your current password first" action={<KeyRound size={20} className="muted" />}>
      <form onSubmit={submit} noValidate className="stack">
        {errors.form && <Banner kind="error">{errors.form}</Banner>}
        <Field label="Current password" type="password" autoComplete="current-password" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} error={errors.current} />
        <div>
          <Field label="New password" type="password" autoComplete="new-password" value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} error={errors.next} />
          <StrengthMeter password={form.next} context={[email]} />
        </div>
        <Field label="Confirm new password" type="password" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} error={errors.confirm} />
        <Button type="submit" loading={busy}>Update password</Button>
      </form>
    </Card>
  );
}

function MfaCard() {
  const dispatch = useAppDispatch();
  const { factors, enrollment, session } = useAppSelector((s) => s.auth);
  const verified = factors.filter((f) => f.status === "verified");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    const r = await dispatch(enrollTotp());
    setBusy(false);
    if (enrollTotp.rejected.match(r)) dispatch(toast("error", String(r.payload ?? "Couldn't start setup.")));
  };

  const confirm = async (e: FormEvent) => {
    e.preventDefault();
    if (!enrollment) return;
    const v = check<"code">(z.object({ code: totpCode }), { code });
    if (!v.ok) return setError(v.errors.code);
    setError(undefined);
    setBusy(true);
    const r = await dispatch(confirmTotp({ factorId: enrollment.factorId, code }));
    setBusy(false);
    if (confirmTotp.rejected.match(r)) { setError(String(r.payload ?? "That code didn't match.")); setCode(""); }
    else setCode("");
  };

  return (
    <Card title="Two-factor authentication" subtitle="Time-based codes from an authenticator app" action={<Fingerprint size={20} className="muted" />}>
      {enrollment ? (
        <form onSubmit={confirm} noValidate className="stack">
          <ol className="steps">
            <li>Scan this QR code with Google Authenticator, Authy, 1Password or similar.</li>
            <li>Enter the 6-digit code it shows to finish.</li>
          </ol>
          <div className="qr">
            <img src={enrollment.qrCode} alt="QR code for your authenticator app" width={168} height={168} />
          </div>
          <details>
            <summary>Can't scan? Enter the key manually</summary>
            <code className="secret">{enrollment.secret}</code>
          </details>
          <Field label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} error={error} className="otp" />
          <div className="row gap">
            <Button type="submit" loading={busy}>Turn on</Button>
            <Button type="button" variant="ghost" onClick={() => dispatch(cancelEnrollment())}>Cancel</Button>
          </div>
        </form>
      ) : verified.length > 0 ? (
        <div className="stack">
          <Banner kind="success"><ShieldCheck size={16} /> Two-factor authentication is <b>on</b>. {session?.aal === "aal2" ? "This session is verified." : "Sign in again to verify this session."}</Banner>
          {verified.map((f) => (
            <div key={f.id} className="factor">
              <Smartphone size={18} />
              <span><strong>{f.friendlyName ?? "Authenticator app"}</strong><small>Added {new Date(f.createdAt).toLocaleDateString()}</small></span>
              <Button variant="danger" onClick={() => void dispatch(removeTotp(f.id))}>Remove</Button>
            </div>
          ))}
        </div>
      ) : (
        <div className="stack">
          <p className="muted">Add a second step so a stolen password alone can't open your account. It's the single biggest boost to your security score.</p>
          <Button onClick={() => void start()} loading={busy}><Smartphone size={16} /> Set up authenticator</Button>
        </div>
      )}
    </Card>
  );
}

function ActivityCard() {
  const audit = useGetAuditQuery(15);
  return (
    <Card title="Account activity" subtitle="Sign-ins and security changes" action={<History size={20} className="muted" />}>
      {audit.data && audit.data.events.length > 0 ? (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Event</th><th>Device</th><th>When</th></tr></thead>
            <tbody>
              {audit.data.events.map((e) => (
                <tr key={e.id}>
                  <td>{label(e.action)}</td>
                  <td className="muted">{describeAgent(e.userAgent)}</td>
                  <td className="muted nowrap">{new Date(e.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">{audit.isLoading ? "Loading…" : audit.isError ? errorMessage(audit.error) : "No activity recorded yet."}</p>
      )}
    </Card>
  );
}

function PostureCard() {
  const posture = useGetPostureQuery();
  return (
    <Card title="Active protections" subtitle="Reported live by the running API gateway" action={<ShieldCheck size={20} className="muted" />} className="wide">
      {posture.data ? (
        <ul className="controls">
          {posture.data.controls.map((c) => (
            <li key={c.id}>
              <CheckCircle2 size={18} className={c.status === "active" ? "ok" : "warn"} />
              <span><strong>{c.title}</strong><small>{c.detail}</small></span>
              {c.status === "demo" && <span className="pill pill-warn">Demo</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{posture.isLoading ? "Loading…" : errorMessage(posture.error)}</p>
      )}
    </Card>
  );
}

export default function Security() {
  return (
    <>
      <PageHeader title="Security center" subtitle="Manage how you sign in and see what's protecting your account." />
      <div className="grid g2">
        <div className="stack gap-lg"><ProfileCard /><PasswordCard /></div>
        <div className="stack gap-lg"><MfaCard /><ActivityCard /></div>
      </div>
      <div className="spacer" />
      <PostureCard />
    </>
  );
}
