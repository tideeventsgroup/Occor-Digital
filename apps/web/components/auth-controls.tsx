"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Icon } from "@/lib/icon";

const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

async function leave() {
  await authClient.signOut();
  window.location.assign("/sign-in");
}

/** Sign-out button for the side rail. */
export function AuthSignOut() {
  return (
    <button type="button" onClick={leave} style={{ all: "unset", cursor: "pointer", marginTop: "auto", display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "10px 4px", fontSize: 12, width: "100%" }}>
      <Icon name="logout" size={22} /><span>Sign out</span>
    </button>
  );
}

/** Company switcher and account menu for the top bar. */
export function AuthTopbar({ current, orgs, userName }: { current: string; orgs: { slug: string; name: string }[]; userName: string }) {
  const [open, setOpen] = useState(false);
  const here = orgs.find((o) => o.slug === current);
  return (
    <div style={{ position: "relative" }}>
      <button type="button" className="orgchip" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        style={{ cursor: "pointer", font: "inherit", color: "inherit" }}>
        <span className="avatar" aria-hidden="true">{initials(here?.name ?? userName)}</span>
        <span>{here?.name ?? userName}</span>
      </button>
      {open && (
        <div role="menu" className="card" style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", minWidth: 240, padding: 8, zIndex: 50, display: "flex", flexDirection: "column", gap: 2 }}>
          <div className="note" style={{ padding: "6px 10px", fontSize: 12 }}>Signed in as {userName}</div>
          {orgs.length > 1 && orgs.map((o) => (
            <a key={o.slug} role="menuitem" href={`/o/${o.slug}`} aria-current={o.slug === current ? "true" : undefined} style={{ padding: "8px 10px", borderRadius: 8, fontWeight: o.slug === current ? 700 : 500 }}>{o.name}</a>
          ))}
          <a role="menuitem" href="/no-organisation" style={{ padding: "8px 10px", borderRadius: 8 }}>Set up another company</a>
          <button type="button" role="menuitem" onClick={leave} style={{ all: "unset", cursor: "pointer", padding: "8px 10px", borderRadius: 8 }}>Sign out</button>
        </div>
      )}
    </div>
  );
}
