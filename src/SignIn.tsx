// Sign-in screen, including the one-time "set a new password" step that Cognito asks
// for after an invite's temporary password. Never logs or stores the password.
import { useState, type FormEvent } from "react";
import { completeNewPassword, signIn } from "./auth";

export function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [needsNew, setNeedsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      if (needsNew) {
        await completeNewPassword(password);
        onDone();
      } else {
        const r = await signIn(email.trim(), password);
        if (r.status === "new_password_required") {
          setNeedsNew(true);
          setPassword("");
        } else onDone();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="signin">
      <p className="eyebrow">Paridhi weds Pranjal</p>
      <h1>Wedding planner</h1>
      <form onSubmit={submit} className="card">
        {!needsNew && (
          <label>
            Email
            <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
        )}
        <label>
          {needsNew ? "Choose a new password" : "Password"}
          <input
            type="password"
            autoComplete={needsNew ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button disabled={busy}>{busy ? "Please wait…" : needsNew ? "Save and continue" : "Sign in"}</button>
      </form>
    </main>
  );
}
