import { Suspense } from "react";
import { redirect } from "next/navigation";
import "../auth.css";
import { AuthShell } from "@/components/auth/auth-shell";
import { CustomSignIn } from "@/components/custom-sign-in";
import { authMode } from "@/lib/env";
import { DEMO_PEOPLE } from "@/lib/data/demo";
import { demoSignIn } from "@/app/actions";
import { identity } from "@/lib/session";

export const dynamic = "force-dynamic"; // the page depends on who is signed in
export const metadata = { title: "Sign in" };

export default async function SignInPage() {
  if (authMode === "live") {
    if (await identity()) redirect("/"); // already signed in
    return (
      <Suspense fallback={null}>
        <CustomSignIn title="Welcome back" />
      </Suspense>
    );
  }
  return (
    <AuthShell help="Demo mode. Real sign-in switches on when the database and Better Auth secret are set.">
      <div>
        <h1>Welcome back</h1>
        <p className="sub">Demo mode. Choose who to sign in as.</p>
      </div>
      <form action={demoSignIn} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {DEMO_PEOPLE.map((p, i) => (
          <label key={p.userId} className="row" style={{ border: "1px solid var(--line)", borderRadius: 12, padding: "10px 12px", cursor: "pointer", display: "flex", gap: 10, alignItems: "center", background: "var(--card)" }}>
            <input type="radio" name="user" value={p.userId} defaultChecked={i === 0} style={{ accentColor: "var(--brand-600)" }} />
            <span className="avatar" aria-hidden="true">{p.name.split(" ").map((s) => s[0]).join("")}</span>
            <span style={{ minWidth: 0, flex: 1 }}><b>{p.name}</b><br /><small className="muted">{p.role} · {p.org === "raven" ? "Raven Security" : "Northgate Security"}</small></span>
          </label>
        ))}
        <button className="btn p xl block" type="submit"><span className="bl">Continue</span></button>
      </form>
    </AuthShell>
  );
}
