import { redirect } from "next/navigation";
import { can } from "@occur/permissions";
import { CATEGORIES } from "@occur/modules";
import { alertsFor } from "@/lib/alerts";
import { appHref, appsFor } from "@/lib/apps";
import { repo, viewerFor } from "@/lib/session";
import { LaunchpadTiles } from "@/components/launchpad-tiles";

export const metadata = { title: "Launchpad" };

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Europe/London" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default async function Launchpad({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const v = await viewerFor(org);
  const r = await repo();
  const clientOnly = v.member.roles.every((x) => x.startsWith("client_"));
  if (clientOnly && can(v.actor, "client.portal.read")) redirect(`/o/${org}/portal`);
  const [brand, access, alerts] = await Promise.all([r.branding(v.org.id), r.appAccess(v.org.id), clientOnly ? [] : alertsFor(v, r)]);
  const apps = appsFor(v.actor.roles, access);
  const banner = brand.app.banner;
  return (
    <>
      <section className={`hero${banner.kind === "image" && banner.image ? " image" : ""}`}>
        <h1>{greeting()}, {v.name.split(" ")[0]}</h1>
        <p>Select an application to get started</p>
        <div
          className="art" aria-hidden="true"
          style={banner.kind === "image" && banner.image ? { backgroundImage: `linear-gradient(rgba(0,0,0,${banner.overlay / 100}),rgba(0,0,0,${banner.overlay / 100})), url("${banner.image.replace(/["\\\n\r]/g, encodeURIComponent)}")` }
            : banner.kind === "colour" ? { background: "var(--brand-600)" } : undefined}
        />
      </section>
      {alerts.length > 0 && (
        <section className="card" aria-labelledby="att-h" style={{ marginBottom: 24 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 id="att-h" style={{ margin: 0 }}>Needs your attention <span className="pill">{alerts.length}</span></h2>
            <a href={`/o/${org}/alerts`}>All alerts</a>
          </div>
          <ul className="alerts">
            {alerts.slice(0, 4).map((a) => (
              <li key={a.key}><span className={`dot ${a.tone}`} aria-hidden="true" /><div><a href={`/o/${org}/apps/${a.path}`}>{a.title}</a><br /><small className="muted">{a.detail}</small></div></li>
            ))}
          </ul>
        </section>
      )}
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2 style={{ margin: 0, fontSize: 20 }}>Your applications <span className="pill">{apps.length}</span></h2>
      </div>
      <LaunchpadTiles
        categories={CATEGORIES}
        tiles={apps.map((m) => ({ key: m.key, name: m.name, line: m.line, icon: m.icon, colour: m.colour, category: m.category, href: appHref(org, m), soon: m.status !== "available" }))}
      />
    </>
  );
}
