import { ArrowRight, CheckCircle2, Circle, Clock, Compass, KeyRound, ScanSearch, Server, ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { PageHeader } from "../components/Layout";
import { Card } from "../components/ui";
import { useGetAuditQuery, useGetMeQuery } from "../lib/api";
import { formatDuration, greeting, useNow } from "../lib/hooks";
import { label } from "../lib/labels";
import { useAppSelector } from "../store";

const C = 2 * Math.PI * 52;

function ScoreRing({ score }: { score: number }) {
  const tone = score >= 80 ? "good" : score >= 50 ? "mid" : "low";
  return (
    <div className={`ring-wrap ${tone}`}>
      <svg viewBox="0 0 120 120" role="img" aria-label={`Security score ${score} out of 100`}>
        <circle cx="60" cy="60" r="52" className="ring-bg" />
        <circle cx="60" cy="60" r="52" className="ring-fg" strokeDasharray={`${(C * score) / 100} ${C}`} transform="rotate(-90 60 60)" />
      </svg>
      <div className="ring-text"><strong>{score}</strong><span>/ 100</span></div>
    </div>
  );
}

const services = [
  { to: "/navigation", icon: Compass, title: "Navigation", text: "Distance, bearing and walking time between two points.", badge: "Live", tone: "ok" },
  { to: "/detection", icon: ScanSearch, title: "Detection", text: "Object, currency and face detection on an image.", badge: "Pipeline ready", tone: "wait" },
  { to: "/safety", icon: ShieldAlert, title: "Safety", text: "Hazard scan for fire and knives.", badge: "Pipeline ready", tone: "wait" },
] as const;

export default function Dashboard() {
  const session = useAppSelector((s) => s.auth.session);
  const factors = useAppSelector((s) => s.auth.factors);
  const me = useGetMeQuery();
  const audit = useGetAuditQuery(5);
  const now = useNow();

  if (!session) return null;
  const mfaOn = factors.some((f) => f.status === "verified");
  const gatewayUp = Boolean(me.data);
  const items = [
    { ok: true, text: "Signed in with a verified token", pts: 10 },
    { ok: session.emailConfirmed, text: "Email address confirmed", pts: 25 },
    { ok: mfaOn, text: "Two-factor authentication enabled", pts: 40, cta: !mfaOn },
    { ok: session.aal === "aal2", text: "This session passed two-factor", pts: 15 },
    { ok: gatewayUp, text: "API gateway verified your token", pts: 10 },
  ];
  const score = items.reduce((a, i) => a + (i.ok ? i.pts : 0), 0);
  const remaining = session.expiresAt - now;
  const name = session.displayName?.split(" ")[0] || session.email.split("@")[0];

  return (
    <>
      <PageHeader title={`${greeting()}, ${name}`} subtitle="Here's the state of your account and the platform services." />

      <div className="grid g3">
        <Card title="Security score" subtitle="Calculated from your real account state" className="score-card">
          <div className="score-body">
            <ScoreRing score={score} />
            <ul className="checklist">
              {items.map((i) => (
                <li key={i.text} className={i.ok ? "done" : ""}>
                  {i.ok ? <CheckCircle2 size={17} /> : <Circle size={17} />}
                  <span>{i.text}</span>
                </li>
              ))}
            </ul>
          </div>
          {!mfaOn && (
            <Link className="btn btn-primary btn-block" to="/security"><KeyRound size={16} /> Turn on two-factor</Link>
          )}
        </Card>

        <Card title="Current session" subtitle="Tokens refresh automatically">
          <dl className="facts">
            <div><dt><Clock size={15} /> Access token expires in</dt><dd className="mono-num">{formatDuration(remaining)}</dd></div>
            <div><dt>Sign-in method</dt><dd className="cap">{session.provider}</dd></div>
            <div><dt>Assurance level</dt><dd><span className={`pill ${session.aal === "aal2" ? "pill-ok" : "pill-warn"}`}>{session.aal === "aal2" ? "AAL2 · two-factor" : "AAL1 · password"}</span></dd></div>
            <div><dt>Email</dt><dd className="truncate">{session.email}</dd></div>
          </dl>
        </Card>

        <Card title="API gateway" subtitle="Express · verifies every request">
          <dl className="facts">
            <div><dt><Server size={15} /> Status</dt><dd><span className={`pill ${gatewayUp ? "pill-ok" : me.isLoading ? "pill-wait" : "pill-bad"}`}>{gatewayUp ? "Online" : me.isLoading ? "Checking…" : "Unreachable"}</span></dd></div>
            <div><dt>Profile created</dt><dd>{me.data ? new Date(me.data.profile.createdAt).toLocaleDateString() : "—"}</dd></div>
            <div><dt>Token check</dt><dd>{gatewayUp ? "Signature, issuer, audience, expiry" : "—"}</dd></div>
          </dl>
          {!gatewayUp && !me.isLoading && <p className="muted small">Start it with <code>npm run dev:api</code> from the project root.</p>}
        </Card>
      </div>

      <h2 className="section-title">Services</h2>
      <div className="grid g3">
        {services.map(({ to, icon: Icon, title, text, badge, tone }) => (
          <Link key={to} to={to} className="service-card">
            <span className="svc-icon"><Icon size={22} /></span>
            <h3>{title}</h3>
            <p>{text}</p>
            <div className="svc-foot">
              <span className={`pill pill-${tone}`}>{badge}</span>
              <ArrowRight size={18} />
            </div>
          </Link>
        ))}
      </div>

      <h2 className="section-title">Recent activity</h2>
      <Card>
        {audit.data && audit.data.events.length > 0 ? (
          <ul className="timeline">
            {audit.data.events.map((e) => (
              <li key={e.id}><span className="dot" /><strong>{label(e.action)}</strong><time>{new Date(e.createdAt).toLocaleString()}</time></li>
            ))}
          </ul>
        ) : (
          <p className="muted">{audit.isLoading ? "Loading…" : "Nothing yet. Your sign-ins and security changes will appear here."}</p>
        )}
      </Card>
    </>
  );
}
