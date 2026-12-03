import { Settings2 } from "lucide-react";
import { envResult } from "../env";
import { Wordmark } from "./ui";

export function ConfigMissing() {
  const problems = envResult.ok ? [] : envResult.problems;
  return (
    <div className="config-screen">
      <div className="card config-card">
        <Wordmark />
        <div className="config-icon"><Settings2 size={26} /></div>
        <h1>Connect your Supabase project</h1>
        <p className="muted">The app needs two public values before it can sign anyone in.</p>
        <ol className="steps">
          <li>Copy <code>web/.env.example</code> to <code>web/.env</code></li>
          <li>Paste your project <b>URL</b> and <b>publishable key</b> (Supabase → Project Settings → API)</li>
          <li>Restart <code>npm run dev</code></li>
        </ol>
        {problems.length > 0 && (
          <ul className="problems">
            {problems.map((p) => <li key={p}><code>{p}</code></li>)}
          </ul>
        )}
        <p className="muted small">Never paste the <b>service_role</b> or <b>secret</b> key here. Anything in a <code>VITE_</code> variable ships to the browser.</p>
      </div>
    </div>
  );
}
