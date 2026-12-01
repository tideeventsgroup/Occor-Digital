"use client";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Icon } from "@/lib/icon";
import { AuthShell } from "@/components/auth/auth-shell";
import { Field } from "@/components/auth/fields";

type Step = "password" | "forgot" | "sent";

/** Only follow same-site paths, never an address someone put in the link. */
function safeNext(raw: string | null): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\") ? raw : "/";
}

const Spinner = () => <span className="spin" aria-hidden="true"></span>;

/** OCCUR's own sign-in screens (from the design). Better Auth does the authentication. */
export function CustomSignIn({ title, message: intro }: { title: string; message?: string }) {
  const next = safeNext(useSearchParams().get("redirect_url"));
  const [step, setStep] = useState<Step>("password");
  const [who, setWho] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong. Please try again."); }
    finally { setBusy(false); }
  }

  const onPassword = (ev: FormEvent) => { ev.preventDefault(); void run(async () => {
    const id = who.trim();
    const res = id.includes("@")
      ? await authClient.signIn.email({ email: id, password })
      : await authClient.signIn.username({ username: id, password });
    if (res.error) throw new Error(res.error.status === 429 ? "Too many attempts. Wait a minute and try again." : "That email, username or password is not right.");
    setDone(true);
    window.location.assign(next);
  }); };

  const onForgot = (ev: FormEvent) => { ev.preventDefault(); void run(async () => {
    const id = who.trim();
    if (!id.includes("@")) throw new Error("Enter the email address on your account.");
    await authClient.requestPasswordReset({ email: id, redirectTo: "/reset-password" });
    setStep("sent"); // The same message whether or not an account exists.
  }); };

  const to = (s: Step) => { setStep(s); setError(null); };
  const status = <div aria-live="polite">{error && <p role="alert" className="err">{error}</p>}</div>;

  if (step === "forgot" || step === "sent") {
    return (
      <AuthShell help={<>Remembered it? <a href="#" onClick={(e) => { e.preventDefault(); to("password"); }}>Sign in</a></>}>
        {step === "forgot" ? (
          <form key="forgot" onSubmit={onForgot} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <span className="badge-ic"><Icon name="lock" size={28} /></span>
            <div><h1>Forgot your password?</h1><p className="sub">Enter the email on your account and we will send you a link to choose a new password.</p></div>
            <Field label="Email" id="forgot-email" type="email" value={who} onChange={setWho} autoComplete="email" />
            {status}
            <button type="submit" className={`btn p xl block${busy ? " loading" : ""}`} disabled={busy}><Spinner /><span className="bl">Send link</span></button>
            <button type="button" className="btn g block" onClick={() => to("password")}><Icon name="left" size={16} /> Back to sign in</button>
          </form>
        ) : (
          <div key="sent" style={{ display: "flex", flexDirection: "column", gap: 18 }} aria-live="polite">
            <span className="badge-ic ok"><svg className="i draw" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7" /></svg></span>
            <div><h1>Check your inbox</h1><p className="sub">If an account exists for that email, a link to choose a new password is on its way. It works for one hour. Check spam if it has not arrived in 5 minutes.</p></div>
            <button type="button" className="btn g block" onClick={() => to("password")}>Back to sign in</button>
          </div>
        )}
      </AuthShell>
    );
  }

  return (
    <AuthShell help={<>New to OCCUR? <a href="/sign-up">Create a company account</a></>}>
      <form key="password" onSubmit={onPassword} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div><h1>{title}</h1><p className="sub">{intro ?? "Sign in with your username or the email your company invited."}</p></div>
        <Field label="Email or username" id="login-email" value={who} onChange={setWho} autoComplete="username" />
        <Field label="Password" id="login-pw" type="password" icon="lock" value={password} onChange={setPassword} autoComplete="current-password"
          aside={<a href="#" onClick={(e) => { e.preventDefault(); to("forgot"); }}>Forgot password?</a>} />
        {status}
        <button type="submit" className={`btn p xl block${busy || done ? " loading" : ""}`} disabled={busy || done}><Spinner /><span className="bl">Sign in</span></button>
      </form>
    </AuthShell>
  );
}
