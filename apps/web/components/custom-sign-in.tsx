"use client";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth, useSignIn } from "@clerk/nextjs";
import { Icon } from "@/lib/icon";
import { AuthShell } from "@/components/auth/auth-shell";
import { Field, MIN_PW, OtpBoxes, PasswordMeter, strength } from "@/components/auth/fields";

type Step = "password" | "code" | "forgot" | "sent" | "reset";
type Factor = "email_code" | "totp" | "phone_code";

function message(err: unknown): string {
  const e = err as { errors?: { longMessage?: string; message?: string }[]; longMessage?: string; message?: string };
  return e?.errors?.[0]?.longMessage || e?.longMessage || e?.errors?.[0]?.message || e?.message || "Something went wrong. Please try again.";
}

/** Only follow same-site paths, never an address someone put in the link. */
function safeNext(raw: string | null): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\") ? raw : "/";
}

const Spinner = () => <span className="spin" aria-hidden="true"></span>;

/**
 * OCCUR's own sign-in screens (from the design), built on Clerk's custom-flow hooks. Clerk still does the
 * authentication. Clerk's newer hooks are used because they also run Clerk Protect's security check for us.
 */
export function CustomSignIn({ title, message: intro }: { title: string; message?: string }) {
  const { isLoaded } = useAuth();
  const { signIn } = useSignIn();
  const next = safeNext(useSearchParams().get("redirect_url"));
  const [step, setStep] = useState<Step>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [factor, setFactor] = useState<Factor>("email_code");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  /** Turns a finished sign-in into a session and moves on. */
  async function finish(): Promise<boolean> {
    if (signIn.status !== "complete") return false;
    const { error: e } = await signIn.finalize({ navigate: ({ decorateUrl }) => { window.location.assign(decorateUrl(next)); } });
    if (e) throw e;
    setDone(true);
    return true;
  }

  /** The step after the first factor: a protect check we could not run, or a second factor. */
  async function afterFirstFactor() {
    if (await finish()) return;
    const status = signIn.status as string;
    if (status === "needs_second_factor" || status === "needs_client_trust") return secondStep();
    if (status === "needs_protect_check" || signIn.protectCheck) throw new Error("Clerk's security check could not be completed. Reload the page and try again.");
    throw new Error("We could not finish signing you in. Please try again.");
  }

  /** Clerk may ask for a second step: an authenticator code, or an emailed code on a new device. */
  async function secondStep() {
    const options = signIn.supportedSecondFactors ?? [];
    const pick = options.find((f) => f.strategy === "totp") ?? options.find((f) => f.strategy === "email_code") ?? options.find((f) => f.strategy === "phone_code");
    if (!pick) throw new Error("This account needs a verification method that is not available here. Contact your administrator.");
    setFactor(pick.strategy as Factor);
    if (pick.strategy === "email_code") { const r = await signIn.mfa.sendEmailCode(); if (r.error) throw r.error; setInfo("We emailed you a 6-digit code."); }
    else if (pick.strategy === "phone_code") { const r = await signIn.mfa.sendPhoneCode(); if (r.error) throw r.error; setInfo("We texted you a 6-digit code."); }
    else setInfo(null);
    setCode(""); setStep("code");
  }

  async function run(fn: () => Promise<void>) {
    if (!isLoaded || busy) return;
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(message(e)); setCode((c) => (step === "code" ? "" : c)); }
    finally { setBusy(false); }
  }

  const onPassword = (ev: FormEvent) => { ev.preventDefault(); void run(async () => {
    const { error: e } = await signIn.password({ identifier: email.trim(), password });
    if (e) throw e;
    await afterFirstFactor();
  }); };

  const verify = (c: string) => void run(async () => {
    const r = factor === "totp" ? await signIn.mfa.verifyTOTP({ code: c }) : factor === "phone_code" ? await signIn.mfa.verifyPhoneCode({ code: c }) : await signIn.mfa.verifyEmailCode({ code: c });
    if (r.error) throw r.error;
    if (!(await finish())) throw new Error("That code did not work. Please try again.");
  });

  const onForgot = (ev: FormEvent) => { ev.preventDefault(); void run(async () => {
    const created = await signIn.create({ identifier: email.trim() });
    if (created.error) throw created.error;
    const sent = await signIn.resetPasswordEmailCode.sendCode();
    if (sent.error) throw sent.error;
    setCode(""); setPassword(""); setConfirm(""); setStep("sent");
  }); };

  const pwOk = password.length >= MIN_PW && strength(password).score >= 3 && password === confirm;
  const onReset = (ev: FormEvent) => { ev.preventDefault(); void run(async () => {
    if (code.length < 6) throw new Error("Enter the 6-digit code from your email.");
    if (password !== confirm) throw new Error("The two passwords do not match.");
    const v = await signIn.resetPasswordEmailCode.verifyCode({ code });
    if (v.error) throw v.error;
    const r = await signIn.resetPasswordEmailCode.submitPassword({ password });
    if (r.error) throw r.error;
    if (await finish()) return;
    const status = signIn.status as string;
    if (status === "needs_second_factor" || status === "needs_client_trust") return secondStep();
    throw new Error("We could not reset your password. Please try again.");
  }); };

  const to = (s: Step) => { setStep(s); setError(null); setInfo(null); if (s !== "reset") setCode(""); };
  const status = (
    <div aria-live="polite">
      {info && <p className="note">{info}</p>}
      {error && <p role="alert" className="err">{error}</p>}
    </div>
  );

  if (step === "code") {
    return (
      <AuthShell help={<>Wrong account? <a href="#" onClick={(e) => { e.preventDefault(); to("password"); }}>Back to sign in</a></>}>
        <span className="badge-ic"><Icon name="shield" size={28} /></span>
        <div>
          <h1>Enter your code</h1>
          <p className="sub">{factor === "totp" ? "Open your authenticator app and enter the 6-digit code for OCCUR. It changes every 30 seconds." : "Enter the 6-digit code we sent you."}</p>
        </div>
        <OtpBoxes value={code} onChange={setCode} onComplete={verify} disabled={busy || done} ok={done} />
        {status}
        <button type="button" className={`btn p xl block${busy ? " loading" : ""}`} disabled={!isLoaded || busy || code.length < 6} onClick={() => verify(code)}><Spinner /><span className="bl">Verify and continue</span></button>
        <button type="button" className="btn g block" onClick={() => to("password")}><Icon name="left" size={16} /> Back to sign in</button>
      </AuthShell>
    );
  }

  if (step === "forgot" || step === "sent") {
    return (
      <AuthShell help={<>Remembered it? <a href="#" onClick={(e) => { e.preventDefault(); to("password"); }}>Sign in</a></>}>
        {step === "forgot" ? (
          <form key="forgot" onSubmit={onForgot} className="stack" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <span className="badge-ic"><Icon name="lock" size={28} /></span>
            <div><h1>Forgot your password?</h1><p className="sub">Enter your email or username and we will send a 6-digit code to the email on your account.</p></div>
            <Field label="Email or username" id="forgot-email" value={email} onChange={setEmail} autoComplete="username" />
            {status}
            <button type="submit" className={`btn p xl block${busy ? " loading" : ""}`} disabled={!isLoaded || busy}><Spinner /><span className="bl">Send code</span></button>
            <button type="button" className="btn g block" onClick={() => to("password")}><Icon name="left" size={16} /> Back to sign in</button>
          </form>
        ) : (
          <div key="sent" style={{ display: "flex", flexDirection: "column", gap: 18 }} aria-live="polite">
            <span className="badge-ic ok"><svg className="i draw" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7" /></svg></span>
            <div><h1>Check your inbox</h1><p className="sub">If an account exists for that email, a 6-digit code is on its way. Check spam if it has not arrived in 5 minutes.</p></div>
            <button type="button" className="btn p xl block" onClick={() => to("reset")}><span className="bl">Enter the code</span></button>
            <button type="button" className="btn g block" onClick={() => to("password")}>Back to sign in</button>
          </div>
        )}
      </AuthShell>
    );
  }

  if (step === "reset") {
    return (
      <AuthShell help={<>Need help? Contact your company admin.</>}>
        <form key="reset" onSubmit={onReset} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div><h1>Choose a new password</h1><p className="sub">Enter the code we emailed to {email || "you"}, then a new password. Signing in again will end your other sessions.</p></div>
          <OtpBoxes value={code} onChange={setCode} disabled={busy || done} />
          <Field label="New password" id="reset-pw" type="password" icon="lock" value={password} onChange={setPassword} autoComplete="new-password" placeholder={`At least ${MIN_PW} characters`} minLength={MIN_PW} />
          <PasswordMeter password={password} />
          <Field label="Confirm password" id="reset-pw2" type="password" icon="lock" value={confirm} onChange={setConfirm} autoComplete="new-password" />
          {status}
          <button type="submit" className={`btn p xl block${busy ? " loading" : ""}`} disabled={!isLoaded || busy || !pwOk || code.length < 6}><Spinner /><span className="bl">Save and sign in</span></button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell help={<>New to OCCUR? <a href="/sign-up">Create a company account</a></>}>
      <form key="password" onSubmit={onPassword} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div><h1>{title}</h1><p className="sub">{intro ?? "Sign in with your username or the email your company invited."}</p></div>
        <Field label="Email or username" id="login-email" value={email} onChange={setEmail} autoComplete="username" />
        <Field label="Password" id="login-pw" type="password" icon="lock" value={password} onChange={setPassword} autoComplete="current-password"
          aside={<a href="#" onClick={(e) => { e.preventDefault(); to("forgot"); }}>Forgot password?</a>} />
        {status}
        <button type="submit" className={`btn p xl block${busy || done ? " loading" : ""}`} disabled={!isLoaded || busy || done}><Spinner /><span className="bl">Sign in</span></button>
      </form>
    </AuthShell>
  );
}
