import { dateTime } from "@/lib/format";
import { guard, repo } from "@/lib/session";
import { ActionForm, Submit } from "@/components/forms";
import { Live } from "@/components/live";
import { portalEnquiry } from "../feature-actions";

export const metadata = { title: "Client portal" };

const STATUS: Record<string, { label: string; cls: string }> = {
  open: { label: "Open", cls: "pill warn" }, under_review: { label: "Under review", cls: "pill brand" }, closed: { label: "Closed", cls: "pill ok" }, answered: { label: "Answered", cls: "pill ok" },
};

export default async function Portal({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const v = await guard(org, "client.portal.read");
  const p = await (await repo()).portal(v.org.id);
  const site = new Map(p.sites.map((s) => [s.id, s.name]));
  return (
    <>
      <div className="ph">
        <div><h1>{p.client.name}</h1><p>Your security service with {v.org.name}. Incident summaries are written for you by the security team.</p></div>
        <Live org={org} />
      </div>
      <div className="stats" style={{ marginBottom: 18 }}>
        <div className="stat"><b>{p.stats.hours30d}</b><span>Hours delivered, last 30 days</span></div>
        <div className="stat"><b>{p.stats.patrols30d}</b><span>Patrols completed, last 30 days</span></div>
        <div className="stat"><b>{p.stats.incidents30d}</b><span>Incidents, last 30 days</span></div>
        <div className="stat"><b>{p.sites.length}</b><span>Sites covered</span></div>
      </div>
      <div className="grid2">
        <section className="card tw" tabIndex={0} aria-labelledby="pi-h">
          <h2 id="pi-h">Incidents, last 90 days</h2>
          {p.incidents.length === 0 ? <p className="muted">No incidents. </p> : (
            <table className="t">
              <thead><tr><th scope="col">Reference</th><th scope="col">When</th><th scope="col">Site</th><th scope="col">Type</th><th scope="col">Summary</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {p.incidents.map((i) => (
                  <tr key={i.id}>
                    <td className="mono">{i.reference}</td><td>{dateTime(i.occurredAt)}</td><td>{site.get(i.siteId) ?? ""}</td>
                    <td>{i.category}<br /><small className="muted">{i.severity}</small></td>
                    <td>{i.summary ?? <span className="muted">Summary to follow</span>}</td>
                    <td><span className={STATUS[i.status]?.cls ?? "pill"}>{STATUS[i.status]?.label ?? i.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <div className="stack">
          <section className="card" aria-labelledby="ps-h">
            <h2 id="ps-h">Your sites</h2>
            <ul style={{ margin: 0, paddingLeft: 18, lineHeight: "26px" }}>{p.sites.map((s) => <li key={s.id}><b>{s.name}</b>{s.address ? <><br /><small className="muted">{s.address}</small></> : null}</li>)}</ul>
          </section>
          <section className="card" aria-labelledby="pe-h">
            <h2 id="pe-h">Ask the security team</h2>
            <ActionForm action={portalEnquiry.bind(null, org)} resetOnOk>
              <label className="field"><span>Subject</span><input className="inp" name="subject" required maxLength={500} /></label>
              <label className="field"><span>Details</span><textarea className="inp" name="body" required maxLength={20000} rows={3} /></label>
              <div><Submit>Send</Submit></div>
            </ActionForm>
            {p.enquiries.length > 0 && (
              <ul style={{ listStyle: "none", padding: 0, margin: "14px 0 0" }}>
                {p.enquiries.map((q) => (
                  <li key={q.id} style={{ padding: "10px 0", borderTop: "1px solid var(--line-2)" }}>
                    <b>{q.subject}</b> <span className={STATUS[q.status]?.cls ?? "pill"}>{STATUS[q.status]?.label ?? q.status}</span><br />
                    <small className="muted">{q.reference} · {dateTime(q.createdAt)}</small>
                    {q.answer && <p style={{ margin: "6px 0 0", whiteSpace: "pre-wrap" }}>{q.answer}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
