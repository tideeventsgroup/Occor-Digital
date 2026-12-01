import { notFound } from "next/navigation";
import { dateTime } from "@/lib/format";
import { alertsFor } from "@/lib/alerts";
import { repo, viewerFor } from "@/lib/session";
import { Live } from "@/components/live";

export const metadata = { title: "Alerts" };

export default async function AlertsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const v = await viewerFor(org);
  if (v.member.roles.every((x) => x.startsWith("client_"))) notFound();
  const alerts = await alertsFor(v, await repo());
  return (
    <>
      <div className="crumbs"><a href={`/o/${org}`}>Launchpad</a> › Alerts</div>
      <div className="ph">
        <div><h1>Alerts</h1><p>What needs you now. Only things your role can see are shown.</p></div>
        <Live org={org} />
      </div>
      <section className="card" aria-label="Alerts">
        {alerts.length === 0 ? <p className="notice ok" style={{ margin: 0 }}>Nothing needs your attention right now.</p> : (
          <ul className="alerts">
            {alerts.map((a) => (
              <li key={a.key}>
                <span className={`dot ${a.tone}`} aria-hidden="true" />
                <div><a href={`/o/${org}/apps/${a.path}`}>{a.title}</a><br /><small className="muted">{a.detail}{/T/.test(a.at) ? ` · ${dateTime(a.at)}` : ""}</small></div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="faint" style={{ fontSize: 12 }}>Covers welfare checks, serious incidents, licence expiry and SIA register checks, time, leave and swap approvals, handovers, client enquiries and asset checks. Email and phone notifications switch on once an email provider is connected.</p>
    </>
  );
}
