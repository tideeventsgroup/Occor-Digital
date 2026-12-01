import "server-only";
import { can, entityByKey, permKey } from "@occur/permissions";
import { conflictsFor, findConflicts, type HeldLicence, type RotaShift } from "@occur/ops";
import type { RecordRow, Repository, Viewer } from "./data/types";

export function toRotaShift(r: RecordRow, postLicence: Map<string, string>): RotaShift {
  return {
    id: r.id, employeeId: (r.data.employee_id as string) ?? null, siteId: r.siteId ?? "", post: String(r.data.post ?? ""),
    startsAt: String(r.data.starts_at), endsAt: String(r.data.ends_at), status: r.status, licence: postLicence.get(`${r.siteId}|${r.data.post}`) ?? null,
  };
}

/** Everything the rota checks need, limited to what the viewer can read. */
export async function rotaData(v: Viewer, r: Repository) {
  const readable = (k: string) => can(v.actor, permKey(entityByKey(k)!, "read"));
  const [shifts, posts, licences, employees] = await Promise.all([
    r.listRecords(v.org.id, "shifts", { limit: 2000 }),
    readable("posts") ? r.listRecords(v.org.id, "posts", { limit: 1000 }) : [],
    readable("licences") ? r.listRecords(v.org.id, "licences", { limit: 2000 }) : null,
    readable("employees") ? r.listRecords(v.org.id, "employees", { limit: 2000 }) : null,
  ]);
  const postLicence = new Map(posts.map((p) => [`${p.siteId}|${p.data.name}`, String(p.data.licence ?? "None")]));
  const held: HeldLicence[] = (licences ?? []).map((l) => ({ employeeId: String(l.data.employee_id), kind: String(l.data.kind), expiresOn: String(l.data.expires_on) }));
  return { shifts, postLicence, licences: held, licencesKnown: licences !== null, employees };
}

export async function conflictsForShift(v: Viewer, r: Repository, shift: Omit<RotaShift, "licence">) {
  const d = await rotaData(v, r);
  const all = d.shifts.map((x) => toRotaShift(x, d.postLicence));
  const s = { ...shift, licence: d.postLicence.get(`${shift.siteId}|${shift.post}`) ?? null };
  return conflictsFor(s, all, d.licences).filter((c) => d.licencesKnown || !c.kind.startsWith("licence"));
}

export async function allConflicts(v: Viewer, r: Repository) {
  const d = await rotaData(v, r);
  return { ...d, conflicts: findConflicts(d.shifts.map((x) => toRotaShift(x, d.postLicence)), d.licences).filter((c) => d.licencesKnown || !c.kind.startsWith("licence")) };
}
