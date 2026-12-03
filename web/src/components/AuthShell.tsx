import { Fingerprint, KeyRound, ScanFace, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Wordmark } from "./ui";

const points = [
  { icon: ShieldCheck, title: "Signed, short-lived tokens", text: "Every request is verified against Supabase's public keys." },
  { icon: Fingerprint, title: "Two-factor ready", text: "Add an authenticator app in one minute." },
  { icon: KeyRound, title: "Breach-aware passwords", text: "Weak and leaked passwords are turned away." },
];

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-hero" aria-hidden="false">
        <Wordmark />
        <div className="hero-body">
          <div className="radar" aria-hidden="true">
            <svg viewBox="0 0 240 240" className="radar-art">
              <defs>
                <linearGradient id="rg" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#3DD6B0" />
                  <stop offset="1" stopColor="#2A8CFF" />
                </linearGradient>
              </defs>
              <circle cx="120" cy="120" r="112" className="ring r1" />
              <circle cx="120" cy="120" r="84" className="ring r2" />
              <circle cx="120" cy="120" r="56" className="ring r3" />
              <path d="M120 120 L120 8 A112 112 0 0 1 218 64 Z" className="sweep" />
              <path d="M52 120C70 90 94 76 120 76s50 14 68 44c-18 30-42 44-68 44s-50-14-68-44Z" fill="none" stroke="url(#rg)" strokeWidth="3.5" strokeLinejoin="round" />
              <circle cx="120" cy="120" r="19" fill="url(#rg)" />
              <circle cx="120" cy="120" r="7" fill="#070C16" />
            </svg>
            <ScanFace className="chip c1" size={22} />
          </div>
          <h1>See the world.<br />Safely.</h1>
          <p className="lead-text">An assistive vision platform with navigation, object and currency detection, and hazard alerts, built with security first.</p>
          <ul className="points">
            {points.map(({ icon: Icon, title: t, text }) => (
              <li key={t}>
                <span className="pt-icon"><Icon size={18} /></span>
                <span>
                  <strong>{t}</strong>
                  <small>{text}</small>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="hero-foot">DivyaDrushti · Digital Nexus AI</p>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-mobile-brand"><Wordmark /></div>
          <h2>{title}</h2>
          {subtitle && <p className="muted sub">{subtitle}</p>}
          {children}
          {footer && <div className="auth-footer">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
