import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { appsFor } from "@/lib/apps";
import { repo, viewerFor } from "@/lib/session";
import { Tabs } from "@/components/tabs";

export default async function ControlLayout({ children, params }: { children: ReactNode; params: Promise<{ org: string }> }) {
  const { org } = await params;
  const v = await viewerFor(org);
  if (!appsFor(v.actor.roles, await (await repo()).appAccess(v.org.id)).some((a) => a.key === "control")) notFound();
  const b = `/o/${org}/control`;
  return (
    <>
      <div className="crumbs"><a href={`/o/${org}`}>Launchpad</a> › Control Centre</div>
      <Tabs label="Control Centre" items={[
        { href: b, label: "Overview", exact: true },
        { href: `${b}/users`, label: "Users and roles" },
        { href: `${b}/access`, label: "App access" },
        { href: `${b}/branding`, label: "Branding" },
        { href: `${b}/audit`, label: "Audit log" },
      ]} />
      {children}
    </>
  );
}
