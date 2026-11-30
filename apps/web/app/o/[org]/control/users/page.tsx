import { ROLE_LABELS } from "@occur/permissions";
import { authMode } from "@/lib/env";
import { guard, repo } from "@/lib/session";

export const metadata = { title: "Users and roles" };

export default async function Users({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const v = await guard(org, "users.manage");
  const r = await repo();
  const [members, sites] = await Promise.all([r.members(v.org.id), r.sites(v.org.id)]);
  const siteName = (id: string) => sites.find((s) => s.id === id)?.name ?? id;
  return (
    <>
      <div className="ph"><div><h1>Users and roles</h1><p>People are invited and removed through {authMode === "clerk" ? "Clerk organisation invitations" : "Clerk once it is connected"}. Roles decide what each person can do.</p></div></div>
      <section className="card tw" tabIndex={0} aria-label="People">
        <table className="t">
          <thead><tr><th scope="col">Name</th><th scope="col">Roles</th><th scope="col">Sites</th><th scope="col">Status</th></tr></thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id}>
                <td><b>{m.name}</b><br /><small className="muted">{m.email}</small></td>
                <td>{m.roles.map((x) => ROLE_LABELS[x]).join(", ")}</td>
                <td>{m.siteIds.length ? m.siteIds.map(siteName).join(", ") : <span className="muted">All sites</span>}</td>
                <td><span className={`pill${m.status === "active" ? " ok" : ""}`}>{m.status === "active" ? "Active" : m.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
