"use client";
import { useActionState, useState } from "react";
import { acceptInvitation, type InviteInfo, type Result } from "@/app/live-actions";
import { authClient } from "@/lib/auth-client";
import { Icon } from "@/lib/icon";
import { AuthShell } from "@/components/auth/auth-shell";
import { Field, MIN_PW, PasswordMeter, strength } from "@/components/auth/fields";

/** Accept an invitation: new people set their name, username and password; people already signed in just confirm. */
export function InviteForm({ token, info, signedInAs }: { token: string; info: InviteInfo; signedInAs: string | null }) {
  const [state, action, pending] = useActionState<Result, FormData>(acceptInvitation.bind(null, token), {});
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const wrongAccount = signedInAs !== null && signedInAs.toLowerCase() !== info.email;
  const ready = signedInAs !== null ? !wrongAccount : name.trim().length >= 2 && /^[a-zA-Z0-9_-]{4,64}$/.test(username.trim()) && password.length >= MIN_PW && strength(password).score >= 3;

  return (
    <AuthShell help={<>Already have an account? <a href="/sign-in">Sign in</a></>}>
      <form action={action} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div className="orgcard">
          <span className="avatar" aria-hidden="true" style={{ background: "var(--brand-900)", color: "#fff" }}><Icon name="building" size={20} /></span>
          <div style={{ minWidth: 0 }}>
            <div className="note" style={{ fontSize: 12 }}>You have been invited to join</div>
            <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{info.orgName}</b>
          </div>
        </div>
        {signedInAs === null ? (
          <>
            <div><h1>Join your team</h1><p className="sub">Set up your sign-in for <b>{info.email}</b>. Your company admin decides your role and sites.</p></div>
            <Field label="Your name" id="inv-name" icon="users" name="name" value={name} onChange={setName} autoComplete="name" />
            <Field label="Username" id="inv-user" icon="users" name="username" value={username} onChange={setUsername} autoComplete="username" hint="Letters, numbers, - and _ only, at least 4 characters. Used to sign in." minLength={4} />
            <Field label="Create password" id="inv-pw" type="password" icon="lock" name="password" value={password} onChange={setPassword} autoComplete="new-password" placeholder={`At least ${MIN_PW} characters`} minLength={MIN_PW} />
            <PasswordMeter password={password} />
          </>
        ) : wrongAccount ? (
          <div>
            <h1>Wrong account</h1>
            <p className="sub">You are signed in as {signedInAs}, but this invitation is for {info.email}. Sign out, then open the link again.</p>
          </div>
        ) : (
          <div><h1>Join {info.orgName}</h1><p className="sub">You are signed in as {signedInAs}. Accept to join with the role and sites you were given.</p></div>
        )}
        <div aria-live="polite">{state.error && <p role="alert" className="err">{state.error}</p>}</div>
        {wrongAccount ? (
          <button type="button" className="btn p xl block" onClick={async () => { await authClient.signOut(); window.location.reload(); }}><span className="bl">Sign out</span></button>
        ) : (
          <button type="submit" className={`btn p xl block${pending ? " loading" : ""}`} disabled={pending || !ready}><span className="spin" aria-hidden="true"></span><span className="bl">Accept and join</span></button>
        )}
        <p className="hint" style={{ fontSize: 12, color: "var(--ink-2)" }}>Not expecting this? Ignore this page and the invitation will lapse.</p>
      </form>
    </AuthShell>
  );
}
