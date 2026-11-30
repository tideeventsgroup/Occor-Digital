"use client";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useSignIn } from "@clerk/nextjs";

type Step = "password" | "code" | "forgot" | "reset";

function message(err: unknown): string {
  const e = (err as { errors?: { longMessage?: string; message?: string }[] })?.errors?.[0];
  return e?.longMessage || e?.message || "Something went wrong. Please try again.";
}

/** Only follow same-site paths, never an address someone put in the link. */
function safeNext(raw: string | null): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\") ? raw : "/";
}

/** OCCUR's own sign-in form, built on Clerk's custom-flow hooks. Clerk still does the authentication. */
export function CustomSignIn({ title, message: intro }: { title: string; message?: string }) {
  const { isLoaded, signIn, setActive } = useSignIn();
  const next = safeNext(useSearchParams().get("redirect_url"));
  const [step, setStep] = useState<Step>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [factor, setFactor] = useState<"email_code" | "totp" | "phone_code">("email_code");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function finish(res: { status: string | null; createdSessionId: string | null }) {
    if (res.status === "complete" && res.createdSessionId) {
      await setActive!({ session: res.createdSessionId });
      window.location.assign(next);
      return true;
    }
    return false;
  }

  /** Clerk may ask for a second step: an authenticator code, or an emailed code on a new device. */
  async function secondStep(res: NonNullable<typeof signIn>) {
    const options = res.supportedSecondFactors ?? [];
    const pick = options.find((f) => f.strategy === "totp") ?? options.find((f) => f.strategy === "email_code") ?? options.find((f) => f.strategy === "phone_code");
    if (!pick) throw new Error("This account needs a verification method that is not available here. Contact your administrator.");
    setFactor(pick.strategy as typeof factor);
    if (pick.strategy === "email_code") {
      await res.prepareSecondFactor({ strategy: "email_code" });
      setInfo("We emailed you a code.");
    } else if (pick.strategy === "phone_code") {
      await res.prepareSecondFactor({ strategy: "phone_code" });
      setInfo("We texted you a code.");
    } else setInfo("Enter the code from your authenticator app.");
    setCode("");
    setStep("code");
  }

  async function run(fn: () => Promise<void>) {
    if (!isLoaded || busy) return;
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error && !(e as any).errors ? e.message : message(e)); }
    finally { setBusy(false); }
  }

  const onPassword = (ev: FormEvent) => { ev.preventDefault(); void run(async () => {
    const res = await signIn!.create({ identifier: email.trim(), password });
    if (await finish(res)) return;
    if (res.status === "needs_second_factor" || (res.status as string) === "needs_client_trust") return secondStep(res);
    throw new Error("We could not finish signing you in. Please try again.");
  }); };

  const onCode = (ev: FormEvent) => { ev.preventDefault(); void run(async () => {
    const res = await signIn!.attemptSecondFactor({ strategy: factor, code: code.trim() });
    if (!(await finish(res))) throw new Error("That code did not work. Please try again.");
  }); };

  const onForgot = (ev: FormEvent) => { ev.preventDefault(); void run(async () => {
    await signIn!.create({ strategy: "reset_password_email_code", identifier: email.trim() });
    setInfo("If that email has an account, we have sent a code."); setCode(""); setPassword(""); setStep("reset");
  }); };

  const onReset = (ev: FormEvent) => { ev.preventDefault(); void run(async () => {
    const v = await signIn!.attemptFirstFactor({ strategy: "reset_password_email_code", code: code.trim(), password });
    if (v.status === "needs_second_factor") return secondStep(v);
    if (!(await finish(v))) throw new Error("We could not reset your password. Please try again.");
  }); };

  const back = () => { setStep("password"); setError(null); setInfo(null); setCode(""); };

  return (
    <div className="card stack" style={{ width: "min(440px, 100%)" }}>
      <div style={{ fontWeight: 800, fontSize: 28, letterSpacing: ".04em", color: "var(--brand-900)" }}>OCCUR</div>
      <div>
        <h1 style={{ margin: "0 0 4px", fontSize: 24 }}>{step === "forgot" || step === "reset" ? "Reset your password" : step === "code" ? "Check your code" : title}</h1>
        {step === "password" && intro && <p className="muted" style={{ margin: 0 }}>{intro}</p>}
      </div>
      <div aria-live="polite">
        {info && <p className="muted" style={{ margin: 0 }}>{info}</p>}
        {error && <p role="alert" style={{ margin: 0, color: "var(--danger)", fontWeight: 600 }}>{error}</p>}
      </div>

      {step === "password" && (
        <form onSubmit={onPassword} className="stack">
          <label className="field"><span>Email</span><input className="inp" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="field"><span>Password</span><input className="inp" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <button className="btn p" type="submit" disabled={!isLoaded || busy}>{busy ? "Signing in…" : "Sign in"}</button>
          <button className="btn" type="button" onClick={() => { setStep("forgot"); setError(null); setInfo(null); }}>Forgot your password?</button>
        </form>
      )}

      {step === "code" && (
        <form onSubmit={onCode} className="stack">
          <label className="field"><span>Verification code</span><input className="inp" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} /></label>
          <button className="btn p" type="submit" disabled={!isLoaded || busy}>{busy ? "Checking…" : "Verify"}</button>
          <button className="btn" type="button" onClick={back}>Back</button>
        </form>
      )}

      {step === "forgot" && (
        <form onSubmit={onForgot} className="stack">
          <label className="field"><span>Email</span><input className="inp" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <button className="btn p" type="submit" disabled={!isLoaded || busy}>{busy ? "Sending…" : "Email me a code"}</button>
          <button className="btn" type="button" onClick={back}>Back to sign in</button>
        </form>
      )}

      {step === "reset" && (
        <form onSubmit={onReset} className="stack">
          <label className="field"><span>Code from your email</span><input className="inp" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} /></label>
          <label className="field"><span>New password</span><input className="inp" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <button className="btn p" type="submit" disabled={!isLoaded || busy}>{busy ? "Saving…" : "Set password and sign in"}</button>
          <button className="btn" type="button" onClick={back}>Back to sign in</button>
        </form>
      )}
    </div>
  );
}
