import { CATEGORIES } from "@occur/modules";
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
  const [brand, access] = await Promise.all([r.branding(v.org.id), r.appAccess(v.org.id)]);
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
