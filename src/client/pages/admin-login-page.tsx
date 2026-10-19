import { useState } from "react";
import type { AdminApi } from "../admin-api";

export interface AdminLoginPageProps {
  api: AdminApi;
  onAuthenticated: () => void;
}

export function AdminLoginPage({ api, onAuthenticated }: AdminLoginPageProps) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!token.trim()) {
      setError("Enter the preview token.");
      return;
    }
    setBusy(true);
    setError(null);
    const submitted = token;
    try {
      const ok = await api.login(submitted);
      setToken("");
      if (!ok) {
        setError("Sign-in failed.");
        return;
      }
      onAuthenticated();
    } catch (reason) {
      setToken("");
      setError(reason instanceof Error ? reason.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page page--admin" id="main-content">
      <div className="page-heading">
        <div><span className="eyebrow">Private administration</span><h1>Admin sign in</h1></div>
        <p>The preview credential is exchanged for a signed HttpOnly session cookie.</p>
      </div>
      <section className="admin-panel admin-panel--narrow">
        <label className="field-stack">
          <span>Preview token</span>
          <input
            aria-label="Preview token"
            type="password"
            autoComplete="current-password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") void submit(); }}
          />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-button" type="button" disabled={busy} onClick={() => { void submit(); }}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </section>
    </main>
  );
}
