import type { ReactNode } from "react";
import { brandCss } from "@occur/branding";
import { can, ROLE_LABELS } from "@occur/permissions";
import { appsFor } from "@/lib/apps";
import { authMode } from "@/lib/env";
import { Icon } from "@/lib/icon";
import { repo, viewerFor } from "@/lib/session";
import { signOut, demoReset } from "@/app/actions";
import { RailLink } from "@/components/rail-link";
import { AuthSignOut, AuthTopbar } from "@/components/auth-controls";

const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

export default async function OrgLayout({ children, params }: { children: ReactNode; params: Promise<{ org: string }> }) {
  const { org } = await params;
  const v = await viewerFor(org);
  const r = await repo();
  const brand = await r.branding(v.org.id);
  const orgs = authMode === "live" ? await r.orgsForUser(v.userId) : [];
  const apps = appsFor(v.actor.roles, await r.appAccess(v.org.id));
  const has = (k: string) => apps.some((a) => a.key === k);
  const base = `/o/${org}`;
  const clientOnly = v.member.roles.every((x) => x.startsWith("client_"));

  return (
    <>
      {/* Organisation branding. brandCss only emits validated hex colours. */}
      <style dangerouslySetInnerHTML={{ __html: brandCss(brand) }} />
      <div className={`shell${brand.app.tiles === "brand" ? " brand-tiles" : ""}`}>
        <nav className="rail" aria-label="Main">
          <a className="launcher" href={base} aria-label="All applications"><Icon name="grid" size={24} /></a>
          <RailLink href={base} exact icon="home" label="Home" />
          {has("occurrence") && can(v.actor, "occurrence.read") && <RailLink href={`${base}/occurrence`} icon="m-occurrence" label="Occurrence" />}
          {!clientOnly && <RailLink href={`${base}/alerts`} icon="bell" label="Alerts" />}
          {can(v.actor, "client.portal.read") && <RailLink href={`${base}/portal`} icon="building" label="Portal" />}
          {has("control") && <RailLink href={`${base}/control`} icon="m-control" label="Control" />}
          {authMode === "live" ? (
            <AuthSignOut />
          ) : (
            <form action={signOut} style={{ marginTop: "auto" }}>
              <button className="sr-only-focusable" type="submit" style={{ all: "unset", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "10px 4px", fontSize: 12, width: "100%" }}>
                <Icon name="logout" size={22} /><span>Sign out</span>
              </button>
            </form>
          )}
        </nav>
        <div className="main">
          <header className="topbar">
            <a className="brand" href={base} aria-label={`${brand.displayName} home`}>
              {brand.logo.light ? <img src={brand.logo.light} alt="" /> : <span>{brand.displayName === "OCCUR" ? "OCCUR" : brand.displayName}</span>}
            </a>
            {authMode === "live" ? <AuthTopbar current={org} orgs={orgs} userName={v.name} /> : brand.displayName !== v.org.name && <span className="orgchip"><span className="avatar" aria-hidden="true">{initials(v.org.name)}</span><span>{v.org.name}</span></span>}
            <span className="spacer" />
            {authMode === "demo" && (
              <form action={demoReset}><button className="btn" type="submit" style={{ minHeight: 34, fontSize: 13 }}>Reset demo data</button></form>
            )}
            <span className="me">
              <span className="avatar" aria-hidden="true">{initials(v.name)}</span>
              <span className="who"><b>{v.name}</b><small>{v.member.roles.map((x) => ROLE_LABELS[x]).join(", ")}</small></span>
            </span>
          </header>
          <main className="content" id="main">{children}</main>
          {brand.login.poweredByOccur && <p className="faint" style={{ textAlign: "center", fontSize: 12, margin: "0 0 16px" }}>Secured by OCCUR</p>}
        </div>
      </div>
    </>
  );
}
