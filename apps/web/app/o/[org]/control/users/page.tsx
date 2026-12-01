import { can, ROLE_LABELS, ROLES, entityByKey, permKey } from "@occur/permissions";
import { emailConfigured } from "@/lib/email";
import { dateTime } from "@/lib/format";
import { guard, repo } from "@/lib/session";
import { ActionForm, Submit } from "@/components/forms";
import { inviteMember, revokeInvite } from "../../feature-actions";

export const metadata = { title: "Users and roles" };

export default async function Users({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ revoked?: string }> }) {
  const { org } = await params;
  const sp = await searchParams;
  const v = await guard(org, "users.manage");
  const r = await repo();
  const [members, sites, invitations, clients] = await Promise.all([
    r.members(v.org.id), r.sites(v.org.id), r.invitations(v.org.id),
    can(v.actor, permKey(entityByKey("clients")!, "read")) ? r.listRecords(v.org.id, "clients") : [],
  ]);
  const siteName = (id: string) => sites.find((s) => s.id === id)?.name ?? id;
  const pending = invitations.filter((i) => i.status === "pending");
  const isOwner = v.member.roles.includes("owner");
  return (
    <>
      <div className="ph"><div><h1>Users and roles</h1><p>Invite people by email. {emailConfigured ? "We email each person a link; " : "No email service is set up yet, so open each invitation link below and send it yourself; "}their roles, sites and employee record are applied when they accept.</p></div></div>
      <div role="status">{sp.revoked && <p className="notice ok">Invitation withdrawn.</p>}</div>
      <div className="grid2">
        <section className="card tw" tabIndex={0} aria-label="People">
          <table className="t">
            <thead><tr><th scope="col">Name</th><th scope="col">Roles</th><th scope="col">Sites</th><th scope="col">Status</th></tr></thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <td><b>{m.name}</b><br /><small className="muted">{m.email}</small></td>
                  <td>{m.roles.map((x) => ROLE_LABELS[x]).join(", ")}{m.caseIds.length > 0 && <><br /><small className="muted">{m.caseIds.length} case{m.caseIds.length > 1 ? "s" : ""}</small></>}</td>
                  <td>{m.clientId ? <span className="muted">Client sites</span> : m.siteIds.length ? m.siteIds.map(siteName).join(", ") : <span className="muted">All sites</span>}</td>
                  <td><span className={`pill${m.status === "active" ? " ok" : ""}`}>{m.status === "active" ? "Active" : m.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <div className="stack">
          <section className="card" aria-labelledby="inv-h">
            <h2 id="inv-h">Invite someone</h2>
            <ActionForm action={inviteMember.bind(null, org)} resetOnOk>
              <label className="field"><span>Email</span><input className="inp" type="email" name="email" required maxLength={320} autoComplete="off" /></label>
              <label className="field"><span>Role</span>
                <select className="inp" name="role" defaultValue="officer">{ROLES.filter((x) => isOwner || x !== "owner").map((x) => <option key={x} value={x}>{ROLE_LABELS[x]}</option>)}</select>
              </label>
              <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
                <legend style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>Sites (supervisors and officers)</legend>
                {sites.map((s) => <label key={s.id} className="check"><input type="checkbox" name="site_ids" value={s.id} /> <span>{s.name}</span></label>)}
              </fieldset>
              {clients.length > 0 && (
                <label className="field"><span>Client (client roles only)</span>
                  <select className="inp" name="client_id" defaultValue=""><option value="">None</option>{clients.map((c) => <option key={c.id} value={c.id}>{String(c.data.name)}</option>)}</select>
                </label>
              )}
              <div><Submit>Send invitation</Submit></div>
            </ActionForm>
          </section>
          <section className="card" aria-labelledby="pend-h">
            <h2 id="pend-h">Invitations <span className="pill">{pending.length} pending</span></h2>
            {invitations.length === 0 ? <p className="muted" style={{ margin: 0 }}>None yet.</p> : (
              <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {invitations.slice(0, 20).map((i) => (
                  <li key={i.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--line-2)" }}>
                    <b>{i.email}</b> <span className={`pill${i.status === "accepted" ? " ok" : i.status === "pending" ? " warn" : ""}`}>{i.status === "pending" ? "Pending" : i.status === "accepted" ? "Accepted" : "Withdrawn"}</span><br />
                    <small className="muted">{i.roles.map((x) => ROLE_LABELS[x]).join(", ")}{i.siteIds.length ? ` · ${i.siteIds.map(siteName).join(", ")}` : ""} · {dateTime(i.createdAt)}</small>
                    {i.status === "pending" && (
                      <div className="row" style={{ marginTop: 6 }}>
                        {i.link && <a className="btn" href={i.link}>Open invitation link</a>}
                        <form action={revokeInvite.bind(null, org, i.id)}><button className="btn danger" type="submit">Withdraw</button></form>
                      </div>
                    )}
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
