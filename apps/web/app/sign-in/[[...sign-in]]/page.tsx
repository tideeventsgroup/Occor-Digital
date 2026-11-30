import { Suspense } from "react";
import { CustomSignIn } from "@/components/custom-sign-in";
import { authMode } from "@/lib/env";
import { DEMO_PEOPLE } from "@/lib/data/demo";
import { demoSignIn } from "@/app/actions";

export const metadata = { title: "Sign in" };

export default async function SignInPage() {
  if (authMode === "clerk") {
    return (
      <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 16, background: "var(--brand-900)" }}>
        <Suspense fallback={null}>
          <CustomSignIn title="Sign in to OCCUR" />
        </Suspense>
      </main>
    );
  }
  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 16, background: "var(--brand-900)" }}>
      <div className="card stack" style={{ width: "min(460px, 100%)" }}>
        <div style={{ fontWeight: 800, fontSize: 28, letterSpacing: ".04em", color: "var(--brand-900)" }}>OCCUR</div>
        <div>
          <h1 style={{ margin: "0 0 4px", fontSize: 24 }}>Sign in</h1>
          <p className="muted" style={{ margin: 0 }}>
            Demo mode. Clerk sign-in switches on when its keys are added. Choose who to sign in as.
          </p>
        </div>
        <form action={demoSignIn} className="stack">
          {DEMO_PEOPLE.map((p, i) => (
            <label key={p.userId} className="row" style={{ border: "1px solid var(--line)", borderRadius: 12, padding: "10px 12px", cursor: "pointer" }}>
              <input type="radio" name="user" value={p.userId} defaultChecked={i === 0} />
              <span className="avatar" aria-hidden="true">{p.name.split(" ").map((s) => s[0]).join("")}</span>
              <span><b>{p.name}</b><br /><small className="muted">{p.role} · {p.org === "raven" ? "Raven Security" : "Northgate Security"}</small></span>
            </label>
          ))}
          <button className="btn p" type="submit">Continue</button>
        </form>
      </div>
    </main>
  );
}
