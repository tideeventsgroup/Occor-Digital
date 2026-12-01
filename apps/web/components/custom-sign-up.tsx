"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth, useClerk, useSignIn, useSignUp } from "@clerk/nextjs";
import { Icon } from "@/lib/icon";
import { AuthShell } from "@/components/auth/auth-shell";
import { Field, MIN_PW, OtpBoxes, PasswordMeter, strength } from "@/components/auth/fields";

type Step = "you" | "login" | "company" | "verify" | "invite" | "joining" | "invalid";

function message(err: unknown): string {
  const e = err as { errors?: { longMessage?: string; message?: string }[]; longMessage?: string; message?: string };
  return e?.errors?.[0]?.longMessage || e?.longMessage || e?.errors?.[0]?.message || e?.message || "Something went wrong. Please try again.";
}
const USERNAME_OK = /^[a-zA-Z0-9_-]{4,64}$/;
const USERNAME_RULE = "Choose a username of 4 to 64 characters, using letters, numbers, - and _ only.";
const USERNAME_HINT = "Letters, numbers, - and _ only, at least 4 characters. Used to sign in.";
const STEPS = ["About you", "Sign-in details", "Your company", "Verify email"];
function Progress({ n }: { n: number }) {
  return (
    <div className="steps" role="group" aria-label={`Step ${n} of ${STEPS.length}: ${STEPS[n - 1]}`}>
      <div className="bars" aria-hidden="true">{STEPS.map((_, i) => <i key={i} className={i < n ? "on" : ""} />)}</div>
      <span className="note">Step {n} of {STEPS.length} · {STEPS[n - 1]}</span>
    </div>
  );
}
const Spinner = () => <span className="spin" aria-hidden="true"></span>;

function useCountdown(start: number) {
  const [left, setLeft] = useState(start);
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
  return [left, () => setLeft(start)] as const;
}

/**
 * Two doors into OCCUR, both built on Clerk's custom-flow hooks:
 *  1. A new security company creates its account, verifies its email, and its first organisation is made for it.
 *  2. An invited person (link carries __clerk_ticket) sees who invited them and sets a password.
 */
export function CustomSignUp() {
  const clerk = useClerk();
  const { isLoaded } = useAuth();
  const { signUp } = useSignUp();
  const { signIn } = useSignIn();
  const params = useSearchParams();
  const ticket = params.get("__clerk_ticket");
  const inviteKind = params.get("__clerk_status");
  const [step, setStep] = useState<Step>(ticket && inviteKind !== "sign_in" ? "invite" : "you");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [terms, setTerms] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [inviteEmail, setInviteEmail] = useState<string | null>(null);
  const [secs, restart] = useCountdown(45);
  const started = useRef(false);

  const goHome = () => window.location.assign("/");
  /** Turns a finished attempt into a session without navigating; the caller decides where to go next. */
  const stay = { navigate: () => {} };

  // An invitation for someone who already has an account: the ticket signs them straight in.
  useEffect(() => {
    if (!ticket || inviteKind !== "sign_in" || !isLoaded || started.current) return;
    started.current = true; setStep("joining");
    void (async () => {
      try {
        const r = await signIn.ticket({ ticket });
        if (r.error) throw r.error;
        if (signIn.status === "complete") {
          const f = await signIn.finalize({ navigate: ({ decorateUrl }) => { window.location.assign(decorateUrl("/")); } });
          if (f.error) throw f.error;
        } else { setStep("invalid"); setError("We could not accept that invitation."); }
      } catch (e) { setStep("invalid"); setError(message(e)); }
    })();
  }, [ticket, inviteKind, isLoaded, signIn]);

  // An invitation for a new person: read the invited address from the ticket.
  useEffect(() => {
    if (!ticket || inviteKind === "sign_in" || inviteKind === "complete" || !isLoaded || started.current) return;
    started.current = true;
    void (async () => {
      try { const r = await signUp.ticket({ ticket }); if (r.error) throw r.error; setInviteEmail(signUp.emailAddress ?? null); }
      catch (e) { setStep("invalid"); setError(message(e)); }
    })();
  }, [ticket, inviteKind, isLoaded, signUp]);

  async function run(fn: () => Promise<void>) {
    if (!isLoaded || busy) return;
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }

  const pwOk = password.length >= MIN_PW && strength(password).score >= 3;
  const [first = "", ...rest] = name.trim().split(/\s+/);

  /** Creates the company's organisation once the owner is signed in, then continues into the app. */
  async function makeCompany() {
    const org = await clerk.createOrganization({ name: company.trim() });
    await clerk.setActive({ organization: org.id });
    goHome();
  }

  /** A Clerk Protect check that the page could not run itself. */
  const protectBlocked = () => Boolean(signUp.protectCheck) || (signUp.missingFields as string[]).includes("protect_check");

  const go = (to: Step) => { setError(null); setStep(to); };
  const onYou = (ev: FormEvent) => { ev.preventDefault();
    if (name.trim().length < 2) return setError("Enter your name.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError("Enter a valid work email address.");
    go("login"); };
  const onLogin = (ev: FormEvent) => { ev.preventDefault();
    if (!USERNAME_OK.test(username.trim())) return setError(USERNAME_RULE);
    if (!pwOk) return setError(`Choose a stronger password: at least ${MIN_PW} characters and three of the four rules below.`);
    if (password !== confirm) return setError("The two passwords do not match.");
    go("company"); };
  const onCompany = (ev: FormEvent) => { ev.preventDefault(); void run(async () => {
    if (company.trim().length < 2) throw new Error("Enter your company name.");
    if (!terms) throw new Error("Please agree to the terms to continue.");
    const made = await signUp.password({ emailAddress: email.trim(), username: username.trim(), password, firstName: first, lastName: rest.join(" ") || undefined, legalAccepted: true });
    if (made.error) throw made.error;
    if (protectBlocked()) throw new Error("Clerk's security check could not be completed. Reload the page and try again.");
    const others = (signUp.missingFields as string[]).filter((f) => f !== "email_address");
    if (others.length) throw new Error(`Sign-up also needs: ${others.join(", ").replace(/_/g, " ")}. Contact OCCUR support.`);
    const sent = await signUp.verifications.sendEmailCode();
    if (sent.error) throw sent.error;
    setCode(""); restart(); setStep("verify");
  }); };

  const verify = (c: string) => void run(async () => {
    const v = await signUp.verifications.verifyEmailCode({ code: c });
    if (v.error) throw v.error;
    if (signUp.status === "complete") {
      const f = await signUp.finalize(stay);
      if (f.error) throw f.error;
      await makeCompany();
      return;
    }
    setCode(""); throw new Error("That code did not work. Please try again.");
  });

  const resend = () => void run(async () => { const r = await signUp.verifications.sendEmailCode(); if (r.error) throw r.error; setCode(""); restart(); });

  const onInvite = (ev: FormEvent) => { ev.preventDefault(); void run(async () => {
    if (!USERNAME_OK.test(username.trim())) throw new Error(USERNAME_RULE);
    if (!pwOk) throw new Error(`Choose a stronger password of at least ${MIN_PW} characters.`);
    const u = await signUp.update({ username: username.trim(), password, firstName: first || undefined, lastName: rest.join(" ") || undefined });
    if (u.error) throw u.error;
    if (signUp.status === "complete") {
      const f = await signUp.finalize({ navigate: ({ decorateUrl }) => { window.location.assign(decorateUrl("/")); } });
      if (f.error) throw f.error;
      return;
    }
    throw new Error("We could not finish setting up your account. Ask your company admin to send a new invitation.");
  }); };

  const err = <div aria-live="polite">{error && <p role="alert" className="err">{error}</p>}</div>;
  const signInLink = <>Already using OCCUR? <a href="/sign-in">Sign in</a></>;

  if (step === "invalid") {
    return (
      <AuthShell help={signInLink}>
        <span className="badge-ic"><Icon name="alert" size={28} /></span>
        <div>
          <h1>This invitation can&apos;t be used</h1>
          <p className="sub">This invitation link is not valid, has expired or has already been used. Ask your company admin to send you a new invitation.</p>
        </div>
        <a className="btn p xl block" href="/sign-in"><span className="bl">Go to sign in</span></a>
      </AuthShell>
    );
  }

  if (step === "joining") {
    return (
      <AuthShell help={signInLink}>
        <span className="badge-ic"><Icon name="users" size={28} /></span>
        <div><h1>Joining your team</h1><p className="sub">One moment while we accept your invitation.</p></div>
        {err}
      </AuthShell>
    );
  }

  if (step === "verify") {
    return (
      <AuthShell help={<>Wrong email? <a href="#" onClick={(e) => { e.preventDefault(); setStep("you"); setError(null); }}>Start again</a></>}>
        <Progress n={4} />
        <span className="badge-ic env-anim"><Icon name="mail" size={28} /></span>
        <div>
          <h1>Check your inbox</h1>
          <p className="sub">We sent a 6-digit code to <b style={{ color: "var(--ink)" }}>{email}</b>. Enter it to finish setting up {company || "your company"}.</p>
        </div>
        <OtpBoxes value={code} onChange={setCode} onComplete={verify} disabled={busy} />
        {err}
        <button type="button" className={`btn p xl block${busy ? " loading" : ""}`} disabled={!isLoaded || busy || code.length < 6} onClick={() => verify(code)}><Spinner /><span className="bl">Verify and continue</span></button>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13 }}>
          <span className="note">No email yet?</span>
          <button type="button" className="btn g" disabled={secs > 0 || busy} onClick={resend}>{secs > 0 ? <>Resend in 0:{String(secs).padStart(2, "0")}</> : "Resend code"}</button>
        </div>
      </AuthShell>
    );
  }

  if (step === "invite") {
    return (
      <AuthShell help={<>Already have an account? <a href="/sign-in">Sign in</a></>}>
        <form key="invite" onSubmit={onInvite} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div className="orgcard">
            <span className="avatar" aria-hidden="true" style={{ background: "var(--brand-900)", color: "#fff" }}><Icon name="building" size={20} /></span>
            <div style={{ minWidth: 0 }}>
              <div className="note" style={{ fontSize: 12 }}>You have been invited to OCCUR</div>
              <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{inviteEmail ?? "Checking your invitation…"}</b>
            </div>
          </div>
          <div><h1>Join your team</h1><p className="sub">Set a password to accept the invitation. Your company admin decides your role and sites.</p></div>
          <Field label="Your name" id="inv-name" icon="users" value={name} onChange={setName} autoComplete="name" required={false} />
          <Field label="Username" id="inv-user" icon="users" value={username} onChange={setUsername} autoComplete="username" hint={USERNAME_HINT} minLength={4} />
          <Field label="Create password" id="inv-pw" type="password" icon="lock" value={password} onChange={setPassword} autoComplete="new-password" placeholder={`At least ${MIN_PW} characters`} minLength={MIN_PW} />
          <PasswordMeter password={password} />
          {err}
          <button type="submit" className={`btn p xl block${busy ? " loading" : ""}`} disabled={!isLoaded || busy || !inviteEmail}><Spinner /><span className="bl">Accept and join</span></button>
          <p className="hint" style={{ fontSize: 12, color: "var(--ink-2)" }}>Not expecting this? Ignore this page and the invitation will lapse.</p>
        </form>
      </AuthShell>
    );
  }

  const col = { display: "flex", flexDirection: "column", gap: 18 } as const;
  const head = (n: number, title: string, sub: string) => (
    <div>
      {n === 1 && <span className="pill lav trial" style={{ display: "inline-flex", marginBottom: 14 }}>14-day free trial · no card needed</span>}
      <h1 className="reg-h">{title}</h1>
      <p className="sub">{sub}</p>
    </div>
  );

  if (step === "login") {
    return (
      <AuthShell help={signInLink}>
        <form key="login" onSubmit={onLogin} style={col} noValidate>
          <Progress n={2} />
          {head(2, "Choose how you sign in", "Pick a username and a strong password. You can sign in with either your username or your email.")}
          <Field label="Username" id="reg-user" icon="users" value={username} onChange={setUsername} autoComplete="username" hint={USERNAME_HINT} />
          <Field label="Password" id="reg-pw" type="password" icon="lock" value={password} onChange={setPassword} autoComplete="new-password" placeholder={`At least ${MIN_PW} characters`} />
          <PasswordMeter password={password} />
          <Field label="Confirm password" id="reg-pw2" type="password" icon="lock" value={confirm} onChange={setConfirm} autoComplete="new-password" />
          {err}
          <button type="submit" className="btn p xl block"><span className="bl">Continue</span></button>
          <button type="button" className="btn g block" onClick={() => go("you")}><Icon name="left" size={16} /> Back</button>
        </form>
      </AuthShell>
    );
  }

  if (step === "company") {
    return (
      <AuthShell help={signInLink}>
        <form key="company" onSubmit={onCompany} style={col} noValidate>
          <Progress n={3} />
          {head(3, "Set up your company", "This is the company you will run in OCCUR. You will be the account owner and can invite your team next.")}
          <Field label="Company name" id="reg-co" icon="building" value={company} onChange={setCompany} autoComplete="organization" />
          <label className="cbx" htmlFor="reg-terms"><input id="reg-terms" type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />I agree to the terms of service and the data processing agreement</label>
          <div id="clerk-captcha" />
          {err}
          <button type="submit" className={`btn p xl block${busy ? " loading" : ""}`} disabled={!isLoaded || busy}><Spinner /><span className="bl">Create account and send code</span></button>
          <button type="button" className="btn g block" onClick={() => go("login")} disabled={busy}><Icon name="left" size={16} /> Back</button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell help={signInLink}>
      <form key="you" onSubmit={onYou} style={col} noValidate>
        <Progress n={1} />
        {head(1, "Create your OCCUR account", "Start with you. It takes about two minutes.")}
        <Field label="Your name" id="reg-name" icon="users" value={name} onChange={setName} autoComplete="name" />
        <Field label="Work email" id="reg-email" type="email" value={email} onChange={setEmail} autoComplete="email" />
        {err}
        <button type="submit" className="btn p xl block"><span className="bl">Continue</span></button>
      </form>
    </AuthShell>
  );
}
