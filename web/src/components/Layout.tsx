import { Compass, LayoutDashboard, LogOut, ScanSearch, ShieldAlert, ShieldCheck } from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../store";
import { signOut } from "../store/authSlice";
import { Wordmark } from "./ui";

const nav = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/navigation", label: "Navigation", icon: Compass },
  { to: "/detection", label: "Detection", icon: ScanSearch },
  { to: "/safety", label: "Safety", icon: ShieldAlert },
  { to: "/security", label: "Security", icon: ShieldCheck },
];

export function Layout() {
  const dispatch = useAppDispatch();
  const session = useAppSelector((s) => s.auth.session);
  const name = session?.displayName || session?.email.split("@")[0] || "You";
  return (
    <div className="shell">
      <aside className="sidebar">
        <Wordmark />
        <nav aria-label="Main">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
              <Icon size={19} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="side-foot">
          <div className="me">
            <span className="avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
            <span className="me-text">
              <strong>{name}</strong>
              <small>{session?.email}</small>
            </span>
          </div>
          <button className="btn btn-ghost btn-block" onClick={() => void dispatch(signOut())}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
      <nav className="tabbar" aria-label="Main (mobile)">
        {nav.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => (isActive ? "active" : "")}>
            <Icon size={20} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {children}
    </header>
  );
}
