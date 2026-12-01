"use client";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Icon } from "@/lib/icon";
import { AuthShell } from "@/components/auth/auth-shell";
import { Field, MIN_PW, PasswordMeter, strength } from "@/components/auth/fields";

const Spinner = () => <span className="spin" aria-hidden="true"></span>;

/** The page the password reset email links to: choose a new password. */
export function ResetPassword() {
  const params = useSearchParams();
  const token = params.get("token");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const ok = password.length >= MIN_PW && strength(password).score >= 3 && password === confirm;

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!token || !ok || busy) return;
    setBusy(true); setError(null);
    const res = await authClient.resetPassword({ newPassword: password, token });
    setBusy(false);
    if (res.error) return setError("This link is not valid or has expired. Ask for a new one from the sign-in page.");
    setDone(true);
  };

  if (!token || params.get("error")) {
    return (
      <AuthShell help={<>Back to <a href="/sign-in">sign in</a></>}>
        <span className="badge-ic"><Icon name="alert" size={28} /></span>
        <div><h1>This link can&apos;t be used</h1><p className="sub">The password reset link is not valid or has expired. Ask for a new one from the sign-in page.</p></div>
        <a className="btn p xl block" href="/sign-in"><span className="bl">Go to sign in</span></a>
      </AuthShell>
    );
  }
  if (done) {
    return (
      <AuthShell help={null}>
        <span className="badge-ic ok"><Icon name="check" size={28} /></span>
        <div><h1>Password changed</h1><p className="sub">Your other sessions have been signed out. Sign in with your new password.</p></div>
        <a className="btn p xl block" href="/sign-in"><span className="bl">Sign in</span></a>
      </AuthShell>
    );
  }
  return (
    <AuthShell help={<>Back to <a href="/sign-in">sign in</a></>}>
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div><h1>Choose a new password</h1><p className="sub">At least {MIN_PW} characters, with three of the four rules below.</p></div>
        <Field label="New password" id="reset-pw" type="password" icon="lock" value={password} onChange={setPassword} autoComplete="new-password" placeholder={`At least ${MIN_PW} characters`} minLength={MIN_PW} />
        <PasswordMeter password={password} />
        <Field label="Confirm password" id="reset-pw2" type="password" icon="lock" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        <div aria-live="polite">{error && <p role="alert" className="err">{error}</p>}</div>
        <button type="submit" className={`btn p xl block${busy ? " loading" : ""}`} disabled={busy || !ok}><Spinner /><span className="bl">Save new password</span></button>
      </form>
    </AuthShell>
  );
}
