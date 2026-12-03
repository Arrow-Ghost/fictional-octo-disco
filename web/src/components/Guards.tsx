import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAppSelector } from "../store";
import { selectIsAuthed } from "../store/authSlice";
import { Spinner } from "./ui";

/** Pages that need a fully signed-in user (password/OAuth done, and 2FA verified if enabled). */
export function RequireAuth() {
  const status = useAppSelector((s) => s.auth.status);
  const authed = useAppSelector(selectIsAuthed);
  const loc = useLocation();
  if (status === "loading") return <Spinner />;
  if (!authed) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  return <Outlet />;
}

/** Login / register pages: bounce signed-in users to the dashboard. */
export function PublicOnly() {
  const status = useAppSelector((s) => s.auth.status);
  const authed = useAppSelector(selectIsAuthed);
  const recovery = useAppSelector((s) => s.auth.recovery);
  if (status === "loading") return <Spinner />;
  if (authed && !recovery) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}
