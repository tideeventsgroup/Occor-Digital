import { MODULES } from "@occur/modules";
import { Icon } from "@/lib/icon";
import { repo, viewerFor } from "@/lib/session";

export const metadata = { title: "Control Centre" };

export default async function ControlHome({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const v = await viewerFor(org);
  const r = await repo();
  const [members, admin] = await Promise.all([r.members(v.org.id).catch(() => []), r.brandingAdmin(v.org.id).catch(() => null)]);
  const live = MODULES.filter((m) => m.status === "available").length;
  const cards = [
    { href: "users", icon: "users", title: "Users and roles", text: `${members.filter((m) => m.status === "active").length} active people` },
    { href: "access", icon: "key", title: "App access", text: "Choose which roles can open each application" },
    { href: "branding", icon: "palette", title: "Branding", text: admin ? `Version ${admin.version}${admin.draft ? " · draft waiting" : ""}` : "Your logo, colours and sign-in page" },
    { href: "audit", icon: "history", title: "Audit log", text: "Every change, who made it and when" },
  ];
  return (
    <>
      <div className="ph"><div><h1>Control Centre</h1><p>{v.org.name} · {live} of {MODULES.length} applications built so far</p></div></div>
      <div className="tiles">
        {cards.map((c) => (
          <a key={c.href} className="tile" href={`/o/${org}/control/${c.href}`}>
            <span className="ic"><Icon name={c.icon} size={24} /></span>
            <span><b>{c.title}</b><br /><small>{c.text}</small></span>
          </a>
        ))}
      </div>
    </>
  );
}
