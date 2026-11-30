import { revalidatePath } from "next/cache";
import { MODULES } from "@occur/modules";
import { ROLE_LABELS, ROLES, type RoleKey } from "@occur/permissions";
import { roleCanOpen } from "@/lib/apps";
import { Icon } from "@/lib/icon";
import { guard, repo } from "@/lib/session";

export const metadata = { title: "App access" };
const STAFF = ROLES.filter((r) => !r.startsWith("client")) as RoleKey[];

async function toggle(org: string, form: FormData) {
  "use server";
  const v = await guard(org, "org.apps.manage");
  const app = String(form.get("app"));
  const role = String(form.get("role")) as RoleKey;
  if (!MODULES.some((m) => m.key === app) || !STAFF.includes(role)) return;
  if (app === "control" && (role === "owner" || role === "company_admin")) return;
  await (await repo()).setAppAccess(v.org.id, app, role, form.get("enabled") === "1");
  revalidatePath(`/o/${org}`, "layout");
}

export default async function Access({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const v = await guard(org, "org.apps.manage");
  const access = await (await repo()).appAccess(v.org.id);
  const act = toggle.bind(null, org);
  return (
    <>
      <div className="ph"><div><h1>App access</h1><p>Choose which roles see each application on their Launchpad. Permissions inside each application still apply.</p></div></div>
      <section className="card tw" tabIndex={0} aria-label="Application access by role">
        <table className="t">
          <thead><tr><th scope="col">Application</th>{STAFF.map((r) => <th key={r} scope="col">{ROLE_LABELS[r]}</th>)}</tr></thead>
          <tbody>
            {MODULES.map((m) => (
              <tr key={m.key}>
                <th scope="row" style={{ textAlign: "left", fontWeight: 600 }}><span className="row" style={{ gap: 8, flexWrap: "nowrap" }}><Icon name={m.icon} size={18} />{m.name}</span></th>
                {STAFF.map((r) => {
                  const on = roleCanOpen(m, r, access);
                  const locked = m.key === "control" && (r === "owner" || r === "company_admin");
                  return (
                    <td key={r}>
                      <form action={act}>
                        <input type="hidden" name="app" value={m.key} /><input type="hidden" name="role" value={r} /><input type="hidden" name="enabled" value={on ? "0" : "1"} />
                        <button type="submit" className={`pill${on ? " ok" : ""}`} style={{ border: 0, cursor: locked ? "not-allowed" : "pointer", font: "inherit", fontSize: 12, fontWeight: 600 }}
                          disabled={locked} aria-pressed={on} aria-label={`${m.name} for ${ROLE_LABELS[r]}: ${on ? "on" : "off"}`}>
                          {on ? "On" : "Off"}
                        </button>
                      </form>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
