import type { ReactNode } from "react";
import { CATEGORIES } from "@occur/modules";
import { Icon } from "@/lib/icon";
import { base, moduleContext } from "@/lib/records";
import { Tabs } from "@/components/tabs";
import { Live } from "@/components/live";

/** Modules where several people work on the same thing at once. */
const LIVE = new Set(["operations", "connect", "welfare", "incidents", "attendance", "scheduling", "patrols"]);

export default async function ModuleLayout({ children, params }: { children: ReactNode; params: Promise<{ org: string; key: string }> }) {
  const { org, key } = await params;
  const { m, entities } = await moduleContext(org, key);
  const b = base(org, key);
  const tabs = [{ href: b, label: key === "connect" ? "Chat" : key === "scheduling" ? "Week rota" : "Overview", exact: true }, ...entities.map((e) => ({ href: `${b}/${e.key}`, label: e.plural }))];
  return (
    <>
      <div className="crumbs"><a href={`/o/${org}`}>Launchpad</a> › {CATEGORIES[m.category]} › {m.name}</div>
      <div className="ph">
        <div className="row" style={{ gap: 14 }}>
          <span aria-hidden="true" style={{ width: 48, height: 48, borderRadius: 12, display: "grid", placeItems: "center", color: "#fff", background: m.colour, flex: "none" }}><Icon name={m.icon} size={26} /></span>
          <div><h1>{m.name}</h1><p>{m.line}</p></div>
        </div>
        {LIVE.has(key) && <Live org={org} />}
      </div>
      {tabs.length > 1 && <Tabs label={m.name} items={tabs} />}
      {children}
    </>
  );
}
