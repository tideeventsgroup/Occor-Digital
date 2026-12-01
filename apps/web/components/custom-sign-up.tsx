"use client";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { createCompany } from "@/app/live-actions";
import { Icon } from "@/lib/icon";
import { AuthShell } from "@/components/auth/auth-shell";
import { Field, MIN_PW, PasswordMeter, strength } from "@/components/auth/fields";

type Step = "you" | "login" | "company";

const USERNAME_OK = /^[a-zA-Z0-9_-]{4,64}$/;
const USERNAME_RULE = "Choose a username of 4 to 64 characters, using letters, numbers, - and _ only.";
const USERNAME_HINT = "Letters, numbers, - and _ only, at least 4 characters. Used to sign in.";
const STEPS = ["About you", "Sign-in details", "Your company"];
function Progress({ n }: { n: number }) {
  return (
    <div className="steps" role="group" aria-label={`Step ${n} of ${STEPS.length}: ${STEPS[n - 1]}`}>
      <div className="bars" aria-hidden="true">{STEPS.map((_, i) => <i key={i} className={i < n ? "on" : ""} />)}</div>
      <span className="note">Step {n} of {STEPS.length} · {STEPS[n - 1]}</span>
    </div>
  );
}
const Spinner = () => <span className="spin" aria-hidden="true"></span>;

/** A new security company creates its account and its first organisation. People joining a company use their invitation link instead. */
export function CustomSignUp() {
  const [step, setStep] = useState<Step>("you");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [confirm, setConfirm] = useState("");
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pwOk = password.length >= MIN_PW && strength(password).score >= 3;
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
  const onCompany = async (ev: FormEvent) => {
    ev.preventDefault();
    if (busy) return;
    setError(null);
    if (company.trim().length < 2) return setError("Enter your company name.");
    if (!terms) return setError("Please agree to the terms to continue.");
    setBusy(true);
    const res = await authClient.signUp.email({ email: email.trim(), password, name: name.trim(), username: username.trim() });
    if (res.error) {
      setBusy(false);
      const m = res.error.message ?? "";
      if (/exist|taken|already/i.test(m)) return setError("That email or username is already in use. Sign in instead, or go back and choose another.");
      return setError(m || "We could not create your account. Please try again.");
    }
    const made = await createCompany(company.trim()); // redirects into the new company on success
    if (made?.error) { setBusy(false); setError(made.error); }
  };

  const err = <div aria-live="polite">{error && <p role="alert" className="err">{error}</p>}</div>;
  const signInLink = <>Already using OCCUR? <a href="/sign-in">Sign in</a></>;
  const col = { display: "flex", flexDirection: "column", gap: 18 } as const;
  const heading = (n: number, title: string, sub: string) => (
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
          {heading(2, "Choose how you sign in", "Pick a username and a strong password. You can sign in with either your username or your email.")}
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
          {heading(3, "Set up your company", "This is the company you will run in OCCUR. You will be the account owner and can invite your team next.")}
          <Field label="Company name" id="reg-co" icon="building" value={company} onChange={setCompany} autoComplete="organization" />
          <label className="cbx" htmlFor="reg-terms"><input id="reg-terms" type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />I agree to the terms of service and the data processing agreement</label>
          {err}
          <button type="submit" className={`btn p xl block${busy ? " loading" : ""}`} disabled={busy}><Spinner /><span className="bl">Create account</span></button>
          <button type="button" className="btn g block" onClick={() => go("login")} disabled={busy}><Icon name="left" size={16} /> Back</button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell help={signInLink}>
      <form key="you" onSubmit={onYou} style={col} noValidate>
        <Progress n={1} />
        {heading(1, "Create your OCCUR account", "Start with you. It takes about two minutes.")}
        <Field label="Your name" id="reg-name" icon="users" value={name} onChange={setName} autoComplete="name" />
        <Field label="Work email" id="reg-email" type="email" value={email} onChange={setEmail} autoComplete="email" />
        {err}
        <button type="submit" className="btn p xl block"><span className="bl">Continue</span></button>
      </form>
    </AuthShell>
  );
}
