"use client";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { createCompany } from "@/app/live-actions";
import { Icon } from "@/lib/icon";
import { AuthShell } from "@/components/auth/auth-shell";
import { Field } from "@/components/auth/fields";

const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

/**
 * Where a signed-in person lands when they are in no company yet (or want another): pick one they belong to,
 * or set up a new company. People joining an existing company use the link their admin sent.
 */
export function NoOrganisation({ orgs }: { orgs: { slug: string; name: string }[] }) {
  const [creating, setCreating] = useState(orgs.length === 0);
  const [company, setCompany] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async (ev: FormEvent) => {
    ev.preventDefault(); setBusy(true); setError(null);
    const res = await createCompany(company); // redirects into the new company on success
    if (res?.error) { setError(res.error); setBusy(false); }
  };
  const out = async () => { await authClient.signOut(); window.location.assign("/sign-in"); };

  return (
    <AuthShell help={<>Wrong account? <a href="#" onClick={(e) => { e.preventDefault(); void out(); }}>Sign out</a></>}>
      <span className="badge-ic"><Icon name="building" size={28} /></span>
      <div>
        <h1>{orgs.length ? "Choose your company" : "Set up your company"}</h1>
        <p className="sub">{orgs.length ? "Pick the company you want to open. You can switch at any time." : "You are not in a company yet. Set one up, or open the invitation link your company admin sent you."}</p>
      </div>
      {orgs.length > 0 && (
        <ul className="orglist">
          {orgs.map((o) => (
            <li key={o.slug}>
              <a href={`/o/${o.slug}`} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span className="avatar" aria-hidden="true" style={{ background: "var(--brand-900)", color: "#fff", width: 40, height: 40, borderRadius: "50%", display: "grid", placeItems: "center" }}>{initials(o.name)}</span>
                <span style={{ flex: 1, minWidth: 0 }}><b>{o.name}</b></span>
                <Icon name="right" size={16} />
              </a>
            </li>
          ))}
        </ul>
      )}
      <div aria-live="polite">{error && <p role="alert" className="err">{error}</p>}</div>
      {creating ? (
        <form onSubmit={create} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Field label="Company name" id="new-co" icon="building" value={company} onChange={setCompany} autoComplete="organization" />
          <button type="submit" className={`btn p xl block${busy ? " loading" : ""}`} disabled={busy || !company.trim()}><span className="spin" aria-hidden="true"></span><span className="bl">Create company</span></button>
          {orgs.length > 0 && <button type="button" className="btn g block" onClick={() => setCreating(false)}>Cancel</button>}
        </form>
      ) : (
        <button type="button" className="btn sec xl block" onClick={() => setCreating(true)}>Set up a new company</button>
      )}
    </AuthShell>
  );
}
