import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { assessPassword } from "../lib/passwordStrength";

export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo-mark">
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3DD6B0" />
          <stop offset="1" stopColor="#2A8CFF" />
        </linearGradient>
      </defs>
      <path d="M6 32C14 19 24 13 32 13s18 6 26 19c-8 13-18 19-26 19S14 45 6 32Z" fill="none" stroke="url(#lg)" strokeWidth="4" strokeLinejoin="round" />
      <circle cx="32" cy="32" r="8" fill="url(#lg)" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <Logo />
      <span>
        Divya<b>Drushti</b>
      </span>
    </span>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "ghost" | "danger" | "outline";
  loading?: boolean;
  block?: boolean;
}

export function Button({ variant = "primary", loading, block, children, disabled, className = "", ...rest }: ButtonProps) {
  return (
    <button className={`btn btn-${variant} ${block ? "btn-block" : ""} ${className}`} disabled={disabled || loading} {...rest}>
      {loading && <Loader2 className="spin" size={16} aria-hidden="true" />}
      {children}
    </button>
  );
}

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
  icon?: ReactNode;
}

export function Field({ label, error, hint, icon, type = "text", className = "", ...rest }: FieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  return (
    <div className={`field ${error ? "has-error" : ""} ${className}`}>
      <label htmlFor={id}>{label}</label>
      <div className="control">
        {icon && <span className="lead" aria-hidden="true">{icon}</span>}
        <input
          id={id}
          type={isPassword && shown ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
          {...rest}
        />
        {isPassword && (
          <button type="button" className="reveal" onClick={() => setShown((s) => !s)} aria-label={shown ? "Hide password" : "Show password"}>
            {shown ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        )}
      </div>
      {error ? (
        <p className="msg err" id={`${id}-err`} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="msg" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function StrengthMeter({ password, context }: { password: string; context?: string[] }) {
  const s = assessPassword(password, context);
  if (!password) return null;
  return (
    <div className={`strength s${s.score}`} aria-live="polite">
      <div className="bars" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={s.score >= n ? "on" : ""} />
        ))}
      </div>
      <div className="strength-text">
        <strong>{s.label}</strong>
        {s.hints.length > 0 && <span>{s.hints.join(" · ")}</span>}
      </div>
    </div>
  );
}

export function Banner({ kind, children }: { kind: "error" | "success" | "info"; children: ReactNode }) {
  return (
    <div className={`banner banner-${kind}`} role={kind === "error" ? "alert" : "status"}>
      {children}
    </div>
  );
}

export function Card({ title, subtitle, action, children, className = "" }: { title?: ReactNode; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <header className="card-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p className="muted">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div className="splash" role="status" aria-label={label}>
      <Logo size={56} />
      <div className="splash-bar" />
    </div>
  );
}
