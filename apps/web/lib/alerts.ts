import "server-only";
import { can, entityByKey, permKey } from "@occur/permissions";
import { computeAlerts } from "@occur/ops";
import type { Repository, Viewer } from "./data/types";

/** Alerts for the signed-in person, from records their role already lets them read. */
export async function alertsFor(v: Viewer, r: Repository) {
  await r.runWelfareEscalation(v.org.id);
  const readable = (k: string) => can(v.actor, permKey(entityByKey(k)!, "read"));
  const get = (k: string) => (readable(k) ? r.listRecords(v.org.id, k, { limit: 1000 }) : Promise.resolve(null));
  const [licences, welfare, timeEntries, leave, incidents, handovers, enquiries, assets, swaps, employees] = await Promise.all(
    ["licences", "welfare_checks", "time_entries", "leave_requests", "incidents", "handovers", "enquiries", "assets", "swap_requests", "employees"].map(get),
  );
  const manage = (k: string) => can(v.actor, permKey(entityByKey(k)!, "manage"));
  return computeAlerts({
    userId: v.userId, licences, welfare, timeEntries, leave, incidents, handovers, enquiries, assets, swaps,
    approves: { time: manage("time_entries"), leave: manage("leave_requests"), swaps: manage("swap_requests") },
    names: new Map((employees ?? []).map((e) => [e.id, String(e.data.full_name)])),
  });
}
