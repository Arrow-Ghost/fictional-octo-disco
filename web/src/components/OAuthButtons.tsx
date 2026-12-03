import { signInWithOAuth, type OAuthProvider } from "../store/authSlice";
import { useAppDispatch } from "../store";
import { toast } from "../store/uiSlice";

const providers: { id: OAuthProvider; name: string; mark: string }[] = [
  { id: "google", name: "Google", mark: "G" },
  { id: "github", name: "GitHub", mark: "GH" },
];

export function OAuthButtons({ remember }: { remember: boolean }) {
  const dispatch = useAppDispatch();
  const go = async (provider: OAuthProvider) => {
    const r = await dispatch(signInWithOAuth({ provider, remember }));
    if (signInWithOAuth.rejected.match(r)) dispatch(toast("error", String(r.payload ?? "Couldn't start sign-in.")));
  };
  return (
    <div className="oauth">
      {providers.map((p) => (
        <button key={p.id} type="button" className="btn btn-outline oauth-btn" onClick={() => void go(p.id)}>
          <span className={`mono mono-${p.id}`} aria-hidden="true">{p.mark}</span>
          Continue with {p.name}
        </button>
      ))}
      <div className="or"><span>or use email</span></div>
    </div>
  );
}
