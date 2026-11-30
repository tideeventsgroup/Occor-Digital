"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { SignOutButton, useClerk, useOrganizationList } from "@clerk/nextjs";
import { Icon } from "@/lib/icon";
import { AuthShell } from "@/components/auth/auth-shell";
import { Field } from "@/components/auth/fields";

const Spinner = () => <span className="spin" aria-hidden="true"></span>;
const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
const message = (err: unknown) => (err as { errors?: { longMessage?: string }[] })?.errors?.[0]?.longMessage || "Something went wrong. Please try again.";

/**
 * Where a signed-in person lands when no company is active yet: pick a company, accept an invitation,
 * or set up a new company. Clerk requires an active organisation before OCCUR opens.
 */
export function NoOrganisation() {
  const clerk = useClerk();
  const { isLoaded, userMemberships, userInvitations, setActive } = useOrganizationList({ userMemberships: { infinite: true }, userInvitations: { infinite: true } });
  const [creating, setCreating] = useState(false);
  const [company, setCompany] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const open = async (id: string, slug: string | null) => {
    setBusy(true); setError(null);
    try { await setActive!({ organization: id }); window.location.assign(slug ? `/o/${slug}` : "/"); }
    catch (e) { setError(message(e)); setBusy(false); }
  };
  const accept = async (inv: NonNullable<typeof userInvitations.data>[number]) => {
    setBusy(true); setError(null);
    try { await inv.accept(); await userMemberships.revalidate?.(); await userInvitations.revalidate?.(); }
    catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  };
  const create = async (ev: FormEvent) => {
    ev.preventDefault(); setBusy(true); setError(null);
    try { const org = await clerk.createOrganization({ name: company.trim() }); await open(org.id, org.slug); }
    catch (e) { setError(message(e)); setBusy(false); }
  };

  const orgs = userMemberships.data ?? [];
  const invites = userInvitations.data ?? [];
  // One company and nothing waiting: open it straight away.
  const auto = useRef(false);
  const only = orgs.length === 1 && !invites.length && !userInvitations.isLoading && !userMemberships.isLoading ? orgs[0] : undefined;
  useEffect(() => {
    if (only && !auto.current && !creating) { auto.current = true; void open(only.organization.id, only.organization.slug); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [only?.id]);
  const nothing = isLoaded && !orgs.length && !invites.length;
  const help = (
    <SignOutButton redirectUrl="/sign-in"><a href="#" onClick={(e) => e.preventDefault()}>Sign out</a></SignOutButton>
  );

  return (
    <AuthShell help={<>Wrong account? {help}</>}>
      <span className="badge-ic"><Icon name="building" size={28} /></span>
      <div>
        <h1>{orgs.length ? "Choose your company" : "Join your company"}</h1>
        <p className="sub">{orgs.length ? "Pick the company you want to open. You can switch at any time." : nothing ? "You are not in a company yet. Ask your company admin to invite you, or set up a new company." : "Loading your companies…"}</p>
      </div>
      {orgs.length > 0 && (
        <ul className="orglist">
          {orgs.map((m) => (
            <li key={m.id}>
              <button type="button" disabled={busy} onClick={() => open(m.organization.id, m.organization.slug)}>
                <span className="avatar" aria-hidden="true" style={{ background: "var(--brand-900)", color: "#fff", width: 40, height: 40, borderRadius: "50%", display: "grid", placeItems: "center" }}>{initials(m.organization.name)}</span>
                <span style={{ flex: 1, minWidth: 0 }}><b>{m.organization.name}</b><br /><small className="note">{m.roleName ?? m.role}</small></span>
                <Icon name="right" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {invites.length > 0 && (
        <ul className="orglist" aria-label="Invitations">
          {invites.map((inv) => (
            <li key={inv.id}>
              <button type="button" disabled={busy} onClick={() => accept(inv)}>
                <span style={{ flex: 1 }}><b>{inv.publicOrganizationData.name}</b><br /><small className="note">Invitation · tap to accept</small></span>
                <Icon name="check" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div aria-live="polite">{error && <p role="alert" className="err">{error}</p>}</div>
      {creating ? (
        <form onSubmit={create} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Field label="Company name" id="new-co" icon="building" value={company} onChange={setCompany} autoComplete="organization" />
          <button type="submit" className={`btn p xl block${busy ? " loading" : ""}`} disabled={busy || !company.trim()}><Spinner /><span className="bl">Create company</span></button>
          <button type="button" className="btn g block" onClick={() => setCreating(false)}>Cancel</button>
        </form>
      ) : (
        <button type="button" className="btn sec xl block" onClick={() => setCreating(true)} disabled={!isLoaded}>Set up a new company</button>
      )}
    </AuthShell>
  );
}
