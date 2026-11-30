import { entityByKey } from "@occur/permissions";
import { dateTime } from "@/lib/format";
import { guard, repo } from "@/lib/session";

export const metadata = { title: "Audit log" };
const LABEL: Record<string, string> = {
  "occurrence.entry.submitted": "Occurrence entry saved",
  "occurrence.entry.amended": "Occurrence entry amended",
  "occurrence.entry.reviewed": "Occurrence entry reviewed",
  "branding.draft_saved": "Branding draft saved",
  "branding.draft_discarded": "Branding draft discarded",
  "branding.published": "Branding published",
  "branding.restored_to_draft": "Earlier branding restored to draft",
  "app_access.granted": "Application access granted",
  "app_access.removed": "Application access removed",
  "app_access.set": "Application access changed",
};

const VERB: Record<string, string> = { created: "added", updated: "edited", status: "status changed", archived: "archived" };
function label(action: string) {
  if (LABEL[action]) return LABEL[action];
  const [table, verb] = action.split(".");
  const e = entityByKey(table ?? "");
  return e && verb ? `${e.singular} ${VERB[verb] ?? verb}` : action;
}

export default async function Audit({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const v = await guard(org, "audit.read");
  const events = await (await repo()).audit(v.org.id, 200);
  return (
    <>
      <div className="ph"><div><h1>Audit log</h1><p>Insert-only and hash-chained. Nobody, including OCCUR, can change or delete these records.</p></div></div>
      <section className="card tw" tabIndex={0} aria-label="Audit events">
        {events.length === 0 ? <p className="muted">Nothing recorded yet.</p> : (
          <table className="t">
            <thead><tr><th scope="col">When</th><th scope="col">What</th><th scope="col">Who</th><th scope="col">Record</th><th scope="col">Fingerprint</th></tr></thead>
            <tbody>
              {events.map((a) => (
                <tr key={a.id}>
                  <td className="mono" style={{ whiteSpace: "nowrap" }}>{dateTime(a.createdAt)}</td>
                  <td>{label(a.action)}</td>
                  <td>{a.actor}</td>
                  <td className="muted">{a.recordType}{a.recordId ? ` · ${a.recordId.slice(0, 18)}` : ""}</td>
                  <td className="hash">{a.hash.slice(0, 12)}…</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
