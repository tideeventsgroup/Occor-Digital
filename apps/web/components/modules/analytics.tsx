import { can, entityByKey, permKey } from "@occur/permissions";
import { repo, viewerFor } from "@/lib/session";

const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });

/** Analytics across modules, computed from the records the viewer is allowed to see. */
export async function Analytics({ org }: { org: string }) {
  const v = await viewerFor(org);
  const r = await repo();
  const get = async (k: string) => (can(v.actor, permKey(entityByKey(k)!, "read")) ? r.listRecords(v.org.id, k, { limit: 5000 }) : null);
  const [incidents, time, welfare, tours, licences, invoices, inspections] = await Promise.all(
    ["incidents", "time_entries", "welfare_checks", "patrol_tours", "licences", "invoices", "inspections"].map(get));
  const sites = new Map((await r.sites(v.org.id)).map((s) => [s.id, s.name]));
  const now = Date.now();
  const days30 = now - 30 * 864e5;

  const group = (rows: { key: string }[]) => {
    const m = new Map<string, number>();
    for (const x of rows) m.set(x.key, (m.get(x.key) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const recent = incidents?.filter((x) => Date.parse(String(x.data.occurred_at)) >= days30) ?? [];
  const byCat = group(recent.map((x) => ({ key: String(x.data.category) })));
  const bySite = group(recent.map((x) => ({ key: sites.get(x.siteId ?? "") ?? "Other" })));
  const hours = (time ?? []).filter((x) => x.data.clock_out && x.status === "approved")
    .reduce((s, x) => s + (Date.parse(String(x.data.clock_out)) - Date.parse(String(x.data.clock_in))) / 36e5, 0);
  const toApprove = (time ?? []).filter((x) => x.status === "submitted" || x.status === "queried").length;
  const answered = (welfare ?? []).filter((x) => x.status === "ok").length;
  const missed = (welfare ?? []).filter((x) => x.status === "missed" || x.status === "escalated").length;
  const toursDone = (tours ?? []).filter((x) => x.status === "completed").length;
  const expiring = (licences ?? []).filter((x) => Date.parse(String(x.data.expires_on)) < now + 60 * 864e5);
  const expired = expiring.filter((x) => Date.parse(String(x.data.expires_on)) < now).length;
  const outstanding = (invoices ?? []).filter((x) => x.status === "sent" || x.status === "overdue").reduce((s, x) => s + Number(x.data.amount ?? 0), 0);
  const avgScore = inspections?.length ? Math.round(inspections.reduce((s, x) => s + Number(x.data.score ?? 0), 0) / inspections.length) : null;

  const stats: [string, string | number, string?][] = [];
  if (incidents) stats.push(["Incidents, last 30 days", recent.length, `/o/${org}/apps/incidents/incidents`]);
  if (time) stats.push(["Approved hours", Math.round(hours), `/o/${org}/apps/attendance/time_entries?status=approved`], ["Timesheets to approve", toApprove, `/o/${org}/apps/attendance/time_entries?status=submitted`]);
  if (welfare) stats.push(["Welfare checks answered", answered], ["Welfare checks missed", missed, `/o/${org}/apps/welfare/welfare_checks?status=missed`]);
  if (tours) stats.push(["Patrols completed", `${toursDone} of ${tours.length}`]);
  if (licences) stats.push(["Licences expiring in 60 days", expiring.length - expired, `/o/${org}/apps/compliance/licences`], ["Licences expired", expired, `/o/${org}/apps/compliance/licences`]);
  if (invoices) stats.push(["Invoices outstanding", money.format(outstanding), `/o/${org}/apps/finance/invoices?status=sent`]);
  if (avgScore !== null) stats.push(["Average inspection score", `${avgScore}%`, `/o/${org}/apps/compliance/inspections`]);

  const Bars = ({ title, rows }: { title: string; rows: [string, number][] }) => {
    const max = Math.max(1, ...rows.map((x) => x[1]));
    return (
      <section className="card" aria-label={title}>
        <h2>{title}</h2>
        {rows.length === 0 ? <p className="muted">No incidents in the last 30 days.</p> : (
          <dl className="stack" style={{ margin: 0 }}>
            {rows.map(([k, n]) => (
              <div key={k}><dt className="row" style={{ justifyContent: "space-between" }}><span>{k}</span><b>{n}</b></dt><dd style={{ margin: "4px 0 0" }}><div className="bar" aria-hidden="true"><i style={{ width: `${(n / max) * 100}%` }} /></div></dd></div>
            ))}
          </dl>
        )}
      </section>
    );
  };

  return (
    <>
      {stats.length === 0 && <p className="notice warn">Your role cannot see any of the records Analytics reports on.</p>}
      <div className="stats">
        {stats.map(([label, value, href]) => href
          ? <a key={label} className="stat" href={href}><b>{value}</b><span>{label}</span></a>
          : <div key={label} className="stat"><b>{value}</b><span>{label}</span></div>)}
      </div>
      {incidents && <div className="grid2"><Bars title="Incidents by category (30 days)" rows={byCat} /><Bars title="Incidents by site (30 days)" rows={bySite} /></div>}
      <p className="faint" style={{ fontSize: 12 }}>Figures are worked out live from the records you are allowed to see, so two people can see different totals.</p>
    </>
  );
}
