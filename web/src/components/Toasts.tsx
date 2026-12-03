import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { useEffect } from "react";
import { useAppDispatch, useAppSelector } from "../store";
import { dismissToast, type Toast } from "../store/uiSlice";

const icons = { success: CheckCircle2, error: AlertTriangle, info: Info } as const;

function Item({ t }: { t: Toast }) {
  const dispatch = useAppDispatch();
  useEffect(() => {
    const id = window.setTimeout(() => dispatch(dismissToast(t.id)), 5200);
    return () => window.clearTimeout(id);
  }, [dispatch, t.id]);
  const Icon = icons[t.kind];
  return (
    <div className={`toast toast-${t.kind}`} role={t.kind === "error" ? "alert" : "status"}>
      <Icon size={18} />
      <span>{t.message}</span>
      <button onClick={() => dispatch(dismissToast(t.id))} aria-label="Dismiss"><X size={15} /></button>
    </div>
  );
}

export function Toasts() {
  const toasts = useAppSelector((s) => s.ui.toasts);
  return <div className="toasts">{toasts.map((t) => <Item key={t.id} t={t} />)}</div>;
}
