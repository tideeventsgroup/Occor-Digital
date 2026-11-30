import { can, entityByKey, permKey } from "@occur/permissions";
import { dateTime, time } from "@/lib/format";
import { statusPill, titleOf } from "@/lib/records";
import { repo, viewerFor } from "@/lib/session";

/** Operations live board: who is on duty, what is open, what is due. Only shows what the viewer can see. */
export async function LiveBoard({ org }: { org: string }) {
  const v = await viewerFor(org);
  const r = await repo();
  const sites = new Map((await r.sites(v.org.id)).map((s) => [s.id, s.name]));
  const get = async (k: string) => (can(v.actor, permKey(entityByKey(k)!, "read")) ? r.listRecords(v.org.id, k) : null);
  const [onDuty, incidents, welfare, handovers, shifts] = await Promise.all([get("time_entries"), get("incidents"), get("welfare_checks"), get("handovers"), get("shifts")]);
  const today = new Date().toISOString().slice(0, 10);
  const panels: { title: string; href: string; items: { id: string; text: string; sub: string; pill?: { label: string; cls: string } | null }[] }[] = [];
  if (onDuty) panels.push({ title: "On duty now", href: `/o/${org}/apps/attendance/time_entries?status=open`, items: onDuty.filter((x) => x.status === "open").map((x) => ({ id: x.id, text: x.createdByName ?? "Officer", sub: `${sites.get(x.siteId ?? "") ?? ""} · since ${time(String(x.data.clock_in))}` })) });
  if (welfare) { const e = entityByKey("welfare_checks")!; panels.push({ title: "Welfare checks due or missed", href: `/o/${org}/apps/welfare/welfare_checks`, items: welfare.filter((x) => ["due", "missed", "escalated"].includes(x.status ?? "")).map((x) => ({ id: x.id, text: String(x.data.officer_name), sub: `${sites.get(x.siteId ?? "") ?? ""} · due ${time(String(x.data.due_at))}`, pill: statusPill(e, x.status) })) }); }
  if (incidents) { const e = entityByKey("incidents")!; panels.push({ title: "Open incidents", href: `/o/${org}/apps/incidents/incidents`, items: incidents.filter((x) => x.status !== "closed").map((x) => ({ id: x.id, text: `${x.reference} · ${titleOf(e, x)}`, sub: `${sites.get(x.siteId ?? "") ?? ""} · ${x.data.severity} · ${dateTime(String(x.data.occurred_at))}`, pill: statusPill(e, x.status) })) }); }
  if (handovers) panels.push({ title: "Handovers waiting", href: `/o/${org}/apps/operations/handovers`, items: handovers.filter((x) => x.status === "open").map((x) => ({ id: x.id, text: String(x.data.summary), sub: `${sites.get(x.siteId ?? "") ?? ""} · ${x.data.from_name ?? ""} → ${x.data.to_name ?? ""}` })) });
  if (shifts) panels.push({ title: "Today's shifts", href: `/o/${org}/apps/scheduling/shifts`, items: shifts.filter((x) => String(x.data.starts_at).slice(0, 10) === today && x.status === "published").map((x) => ({ id: x.id, text: String(x.data.post), sub: `${sites.get(x.siteId ?? "") ?? ""} · ${time(String(x.data.starts_at))}–${time(String(x.data.ends_at))}${x.data.employee_id ? "" : " · open shift"}` })) });

  return (
    <div className="grid2" style={{ marginBottom: 18 }}>
      {panels.map((p) => (
        <section key={p.title} className="card" aria-label={p.title}>
          <div className="row" style={{ justifyContent: "space-between" }}><h2 style={{ margin: 0 }}>{p.title} <span className="pill">{p.items.length}</span></h2><a href={p.href}>View all</a></div>
          {p.items.length === 0 ? <p className="muted">Nothing right now.</p> : (
            <ul style={{ listStyle: "none", margin: "10px 0 0", padding: 0 }}>
              {p.items.slice(0, 6).map((i) => <li key={i.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line-2)" }}><b>{i.text}</b> {i.pill && <span className={i.pill.cls}>{i.pill.label}</span>}<br /><small className="muted">{i.sub}</small></li>)}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
