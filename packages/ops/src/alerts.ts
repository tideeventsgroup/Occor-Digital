/**
 * The alerts a person sees in their inbox. Computed from records they are already allowed to read,
 * so an alert never reveals anything their role cannot see. Pass null for a list the viewer cannot read.
 */
import { addDays, ukParts } from "./time.ts";

type Row = { id: string; status?: string | null; siteId?: string | null; reference?: string | null; createdBy?: string; data: Record<string, unknown> };

export interface AlertInput {
  now?: Date;
  userId: string;
  licences?: Row[] | null;
  welfare?: Row[] | null;
  timeEntries?: Row[] | null;
  leave?: Row[] | null;
  incidents?: Row[] | null;
  handovers?: Row[] | null;
  enquiries?: Row[] | null;
  assets?: Row[] | null;
  swaps?: Row[] | null;
  /** Can the viewer approve time, leave, swaps? */
  approves?: { time?: boolean; leave?: boolean; swaps?: boolean };
  /** Name lookups (employee id -> name). */
  names?: ReadonlyMap<string, string>;
}

export type AlertTone = "danger" | "warn" | "brand";
export interface Alert { key: string; tone: AlertTone; title: string; detail: string; path: string; at: string }

export const LICENCE_WARN_DAYS = 30;

export function computeAlerts(i: AlertInput): Alert[] {
  const now = i.now ?? new Date();
  const today = ukParts(now).date;
  const soon = addDays(today, LICENCE_WARN_DAYS);
  const nm = (id: unknown) => (id ? i.names?.get(String(id)) : undefined) ?? "An employee";
  const out: Alert[] = [];

  for (const w of i.welfare ?? []) {
    if (w.status === "escalated") out.push({ key: `welfare:${w.id}`, tone: "danger", title: `Welfare check escalated: ${w.data.officer_name}`, detail: "No answer. Call the officer now and follow the lone worker procedure.", path: `welfare/welfare_checks/${w.id}`, at: String(w.data.due_at) });
    else if (w.status === "missed") out.push({ key: `welfare:${w.id}`, tone: "danger", title: `Welfare check missed: ${w.data.officer_name}`, detail: "Escalates to the supervisor if it is not answered.", path: `welfare/welfare_checks/${w.id}`, at: String(w.data.due_at) });
  }
  for (const x of i.incidents ?? []) {
    if (x.status !== "closed" && ["High", "Critical"].includes(String(x.data.severity))) out.push({ key: `incident:${x.id}`, tone: x.data.severity === "Critical" ? "danger" : "warn", title: `${x.data.severity} incident open: ${x.data.title}`, detail: `${x.reference ?? ""} needs review.`.trim(), path: `incidents/incidents/${x.id}`, at: String(x.data.occurred_at) });
  }
  for (const l of i.licences ?? []) {
    const exp = String(l.data.expires_on ?? "");
    if (!exp) continue;
    if (exp < today) out.push({ key: `licence:${l.id}`, tone: "danger", title: `Licence expired: ${nm(l.data.employee_id)}`, detail: `${l.data.kind} expired on ${exp}. They must not work in a licensed role.`, path: `compliance/licences/${l.id}`, at: exp });
    else if (exp <= soon) out.push({ key: `licence:${l.id}`, tone: "warn", title: `Licence expiring: ${nm(l.data.employee_id)}`, detail: `${l.data.kind} expires on ${exp}.`, path: `compliance/licences/${l.id}`, at: exp });
    if (!l.data.checked_on_register && String(l.data.kind).startsWith("SIA")) out.push({ key: `register:${l.id}`, tone: "brand", title: `Check the SIA register: ${nm(l.data.employee_id)}`, detail: `${l.data.kind} has not been checked on the SIA register.`, path: `compliance/licences/${l.id}`, at: exp });
  }
  if (i.approves?.time) for (const t of i.timeEntries ?? []) {
    if (t.status === "submitted" || t.status === "queried") out.push({ key: `time:${t.id}`, tone: "brand", title: `Time to approve: ${nm(t.data.employee_id)}`, detail: t.data.exception ? String(t.data.exception) : "Clocked hours waiting for approval.", path: `attendance/time_entries/${t.id}`, at: String(t.data.clock_in) });
  }
  if (i.approves?.leave) for (const l of i.leave ?? []) {
    if (l.status === "requested") out.push({ key: `leave:${l.id}`, tone: "brand", title: `Leave request: ${l.data.leave_type}`, detail: `${l.data.start_date} to ${l.data.end_date}`, path: `workforce/leave_requests/${l.id}`, at: String(l.data.start_date) });
  }
  if (i.approves?.swaps) for (const s of i.swaps ?? []) {
    if (s.status === "requested") out.push({ key: `swap:${s.id}`, tone: "brand", title: `${s.data.kind}`, detail: String(s.data.reason ?? ""), path: `scheduling/swap_requests/${s.id}`, at: today });
  }
  for (const h of i.handovers ?? []) {
    if (h.status === "open") out.push({ key: `handover:${h.id}`, tone: "warn", title: `Handover waiting: ${h.data.summary}`, detail: `${h.data.from_name ?? ""} to ${h.data.to_name ?? ""}`, path: `operations/handovers/${h.id}`, at: today });
  }
  for (const e of i.enquiries ?? []) {
    if (e.status === "open") out.push({ key: `enquiry:${e.id}`, tone: "brand", title: `Client enquiry: ${e.data.subject}`, detail: `${e.reference ?? ""} is waiting for an answer.`.trim(), path: `clients/enquiries/${e.id}`, at: today });
  }
  for (const a of i.assets ?? []) {
    const due = String(a.data.next_check ?? "");
    if (a.status === "lost") out.push({ key: `asset:${a.id}`, tone: "danger", title: `Asset lost: ${a.data.name}`, detail: String(a.data.serial ?? ""), path: `assets/assets/${a.id}`, at: today });
    else if (due && due < today) out.push({ key: `asset:${a.id}`, tone: "warn", title: `Asset check overdue: ${a.data.name}`, detail: `Due ${due}.`, path: `assets/assets/${a.id}`, at: due });
  }
  const rank: Record<AlertTone, number> = { danger: 0, warn: 1, brand: 2 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone] || a.at.localeCompare(b.at));
}
