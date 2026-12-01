import "server-only";
import { randomUUID } from "node:crypto";
import { entityByKey, type RecordData } from "@occur/permissions";
import type { RecordRow } from "./types";

/** Example data for demo mode only. Every name is made up. */
export type DemoRecord = RecordRow & { orgId: string };
export interface RecordStore {
  records: Record<string, DemoRecord[]>;
  counters: Record<string, number>;
}

export function nextRef(store: RecordStore, orgId: string, prefix: string, when = new Date()) {
  const y = when.getFullYear();
  const k = `${orgId}:${prefix}:${y}`;
  const v = (store.counters[k] = (store.counters[k] ?? 0) + 1);
  return `${prefix}-${y}-${String(v).padStart(4, "0")}`;
}

export function seedRecords(N: string, R: string): RecordStore {
  const store: RecordStore = { records: {}, counters: {} };
  const now = Date.now();
  const at = (dayOffset: number, h: number, m = 0) => { const d = new Date(now + dayOffset * 864e5); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const date = (dayOffset: number) => new Date(now + dayOffset * 864e5).toISOString().slice(0, 10);
  const add = (entity: string, orgId: string, data: RecordData, o: { id?: string; siteId?: string; status?: string; by?: string; when?: string } = {}) => {
    const e = entityByKey(entity)!;
    const when = o.when ?? new Date(now - 3 * 864e5).toISOString();
    const full: RecordData = {};
    for (const f of e.fields) full[f.key] = data[f.key] ?? (f.type === "boolean" ? false : null);
    const row: DemoRecord = {
      id: o.id ?? randomUUID(), entity, orgId, siteId: e.key === "sites" ? (o.id ?? null) : (o.siteId ?? null),
      reference: e.refPrefix ? nextRef(store, orgId, e.refPrefix, new Date(when)) : null,
      status: e.statuses ? (o.status ?? e.statuses[0]!.key) : null, archived: false,
      createdBy: o.by ?? "user_morag", createdAt: when, updatedAt: when, data: full,
    };
    if (e.key === "sites") row.siteId = row.id;
    (store.records[entity] ??= []).push(row);
    return row.id;
  };

  /* ---- Northgate Security (synthetic) ---- */
  const cMsq = add("clients", N, { name: "Merchant Square Management", contact_name: "Lorna Bain", email: "lorna@merchantsquare.example", phone: "0141 000 0101", portal_enabled: true }, { id: "cli_msq" });
  const cHpo = add("clients", N, { name: "Harbour Point Estates", contact_name: "Iain Moffat", email: "iain@harbourpoint.example", phone: "0131 000 0202" }, { id: "cli_hpo" });
  add("sites", N, { name: "Merchant Square Retail", code: "MSQ", address: "1 Merchant Square, Glasgow", client_id: cMsq, access_notes: "Keyholding: control room safe, code from supervisor. Loading bay opens 05:30.", emergency_contact: "0141 000 0199" }, { id: "site_msq" });
  add("sites", N, { name: "Harbour Point Offices", code: "HPO", address: "Harbour Point, Leith, Edinburgh", client_id: cHpo, access_notes: "Reception desk keys in key press 2.", emergency_contact: "0131 000 0299" }, { id: "site_hpo" });
  add("posts", N, { name: "Main entrance", hours: "06:00–18:00", licence: "Door supervision", duties: "Greet visitors, monitor entrance, radio contact with control." }, { siteId: "site_msq" });
  add("posts", N, { name: "Control room", hours: "24 hours", licence: "CCTV", duties: "Monitor CCTV, log alarms, dispatch patrols." }, { siteId: "site_msq" });
  add("posts", N, { name: "Reception", hours: "07:00–19:00", licence: "Security guarding", duties: "Visitor sign-in, passes, post room." }, { siteId: "site_hpo" });
  add("site_instructions", N, { title: "Fire evacuation", version: 3, body: "On a continuous alarm: radio control, check the panel, open fire exits 1–4, sweep your zone and report to the assembly point at the east car park." }, { siteId: "site_msq", status: "published" });
  add("site_instructions", N, { title: "Late-night opening", version: 1, body: "Thursdays to 21:00. Second officer on the north mall from 17:00." }, { siteId: "site_msq" });
  add("enquiries", N, { client_id: cMsq, subject: "Extra cover for late-night shopping", body: "Can we add a second officer on Thursdays in December?" });
  const conMsq = add("contracts", N, { title: "Merchant Square guarding", client_id: cMsq, site_id_ref: "site_msq", start_date: date(-200), weekly_hours: 168, charge_rate: 21.5, service_levels: "Response to client call within 10 minutes. Monthly report by the 5th." }, { status: "active" });
  add("contracts", N, { title: "Harbour Point reception", client_id: cHpo, site_id_ref: "site_hpo", start_date: date(-90), weekly_hours: 60, charge_rate: 19.75 }, { status: "active" });
  add("invoices", N, { client_id: cMsq, contract_id: conMsq, period_start: date(-60), period_end: date(-31), hours: 720, amount: 15480 }, { status: "sent" });
  add("invoices", N, { client_id: cMsq, contract_id: conMsq, period_start: date(-30), period_end: date(-1), hours: 712, amount: 15308 });
  add("budgets", N, { month: date(0).slice(0, 8) + "01", budget_hours: 730, budget_cost: 9600, notes: "Includes December late-night cover." }, { siteId: "site_msq" });

  const eAisha = add("employees", N, { full_name: "Aisha Khan", email: "aisha@northgate.example", job_title: "Security officer", employment: "Full time", start_date: date(-400), user_id: "user_aisha" }, { id: "emp_aisha" });
  const eRoss = add("employees", N, { full_name: "Ross Gallagher", email: "ross@northgate.example", job_title: "Security officer", employment: "Full time", start_date: date(-700), user_id: "user_ross" }, { id: "emp_ross" });
  const eCallum = add("employees", N, { full_name: "Callum Reid", email: "callum@northgate.example", job_title: "Site supervisor", employment: "Full time", start_date: date(-1200), user_id: "user_callum" }, { id: "emp_callum" });
  const eJamie = add("employees", N, { full_name: "Jamie Lindsay", email: "jamie@northgate.example", job_title: "Relief officer", employment: "Zero hours", start_date: date(-60) }, { id: "emp_jamie" });
  add("leave_requests", N, { leave_type: "Annual leave", start_date: date(21), end_date: date(25), reason: "Family visit." }, { by: "user_aisha" });
  add("reviews", N, { employee_id: eAisha, kind: "Commendation", summary: "Calm handling of a medical emergency in the food court", details: "Client thanked the team in writing." }, { by: "user_callum" });

  const shToday = add("shifts", N, { post: "Main entrance", employee_id: eAisha, starts_at: at(0, 6), ends_at: at(0, 18) }, { siteId: "site_msq", status: "published" });
  add("shifts", N, { post: "Control room", employee_id: eCallum, starts_at: at(0, 7), ends_at: at(0, 19) }, { siteId: "site_msq", status: "published" });
  add("shifts", N, { post: "Reception", employee_id: eRoss, starts_at: at(0, 7), ends_at: at(0, 19) }, { siteId: "site_hpo", status: "published" });
  const shOpen = add("shifts", N, { post: "Main entrance", starts_at: at(1, 18), ends_at: at(2, 6), notes: "Open shift: night cover." }, { siteId: "site_msq", status: "published" });
  add("shifts", N, { post: "Main entrance", employee_id: eJamie, starts_at: at(2, 6), ends_at: at(2, 18) }, { siteId: "site_msq" });
  add("shifts", N, { post: "Control room", employee_id: eAisha, starts_at: at(1, 1), ends_at: at(1, 9), notes: "Cover for sickness." }, { siteId: "site_msq" });
  add("swap_requests", N, { shift_id: shOpen, kind: "Pick up open shift", reason: "Can cover tomorrow night." }, { by: "user_aisha" });
  add("time_entries", N, { employee_id: eAisha, shift_id: shToday, clock_in: at(-1, 5, 56), clock_out: at(-1, 18, 4), method: "Phone" }, { siteId: "site_msq", status: "submitted", by: "user_aisha", when: at(-1, 5, 56) });
  add("time_entries", N, { employee_id: eRoss, clock_in: at(0, 6, 55), method: "Phone" }, { siteId: "site_hpo", status: "open", by: "user_ross", when: at(0, 6, 55) });
  add("time_entries", N, { employee_id: eJamie, clock_in: at(-2, 6, 40), clock_out: at(-2, 18, 0), method: "Supervisor", exception: "Clocked in 20 minutes early" }, { siteId: "site_msq", status: "queried", by: "user_callum", when: at(-2, 6, 40) });
  for (let d = -14; d <= -2; d++) {
    if (d % 7 === 0) continue;
    add("time_entries", N, { employee_id: eAisha, clock_in: at(d, 6), clock_out: at(d, 18), break_minutes: 30, method: "Phone" }, { siteId: "site_msq", status: "approved", by: "user_aisha", when: at(d, 6) });
    if (d % 2 === 0) add("time_entries", N, { employee_id: eRoss, clock_in: at(d, 19), clock_out: at(d + 1, 7), break_minutes: 30, method: "Phone" }, { siteId: "site_hpo", status: "approved", by: "user_ross", when: at(d, 19) });
  }
  add("pay_rates", N, { name: "Base rate", applies_to: "Base rate", rate: 12.6, multiplier: 1 });
  add("pay_rates", N, { name: "Weekend", applies_to: "Weekend", multiplier: 1.15 });
  add("pay_rates", N, { name: "Overtime over 48 hours", applies_to: "Overtime", multiplier: 1.5 });
  add("pay_rates", N, { name: "Merchant Square premium", applies_to: "Site premium", rate: 0.5, site_id_ref: "site_msq" });
  add("pay_rates", N, { name: "Nights 22:00–06:00", applies_to: "Night", multiplier: 1.1 });
  add("pay_rates", N, { name: "Bank holiday", applies_to: "Bank holiday", multiplier: 1.5 });
  add("pay_runs", N, { period_start: date(-30), period_end: date(-1), hours: 1412, gross: 18904.5, bank_holidays: "Scotland", export_to: "BrightPay" }, { status: "exported" });
  add("pay_runs", N, { period_start: date(-14), period_end: date(-1), bank_holidays: "Scotland", overtime_after: 48, export_to: "CSV" });
  const vac = add("vacancies", N, { title: "Door supervisor (nights)", site_id_ref: "site_msq", licence: "Door supervision", positions: 2, description: "Four on, four off. SIA door supervisor licence required." });
  add("applicants", N, { vacancy_id: vac, full_name: "Sam Ferguson", email: "sam@example.com", sia_licence: "1015 0000 0000 0001", bs7858_id: true, bs7858_rtw: true }, { status: "vetting" });
  add("applicants", N, { vacancy_id: vac, full_name: "Priya Shah", email: "priya@example.com" }, { status: "screening" });

  add("handovers", N, { summary: "Night to day handover", from_name: "Night officer", to_name: "Aisha Khan", keys_radios: "Radio 4, bin store keys", notes: "Loading bay shutter sticking; facilities told." }, { siteId: "site_msq", status: "acknowledged", when: at(0, 6) });
  add("handovers", N, { summary: "Day to night handover", from_name: "Ross Gallagher", to_name: "Night officer", keys_radios: "Reception keys, radio 2" }, { siteId: "site_hpo", when: at(0, 8) });
  const inc1 = add("incidents", N, { title: "Shoplifting at the pharmacy", category: "Theft", severity: "Medium", occurred_at: at(-1, 15, 20), description: "Male left the pharmacy with unpaid items. Stopped at the north exit, items recovered.", action_taken: "Police called, CCTV saved.", police_ref: "PS-20261129-0001", client_summary: "Theft at the pharmacy, items recovered, police attended." }, { siteId: "site_msq", status: "under_review", by: "user_aisha", when: at(-1, 15, 40) });
  add("incidents", N, { title: "Fire exit 3 blocked by stock cages", category: "Other", severity: "High", occurred_at: at(0, 13, 36), description: "East corridor fire exit blocked. Store manager told, cages moved." }, { siteId: "site_msq", by: "user_callum", when: at(0, 13, 40) });
  add("incidents", N, { title: "Damage to car park barrier", category: "Damage", severity: "Low", occurred_at: at(0, 8, 10), description: "Delivery van clipped the level 1 exit barrier." }, { siteId: "site_hpo", by: "user_ross", when: at(0, 8, 20) });
  const case1 = add("cases", N, { title: "Repeat thefts at the pharmacy", incident_id: inc1, lead: "Ines Murray", scope: "Link the November thefts and prepare a pack for the police." }, { id: "case_thefts" });
  const case2 = add("cases", N, { title: "Complaint about officer conduct", lead: "Morag Fraser", scope: "Confidential HR investigation. Restricted to the lead." }, { id: "case_complaint" });
  add("evidence", N, { case_id: case2, description: "Complainant's email", kind: "Document", location: "HR file", restricted: true });
  add("evidence", N, { case_id: case1, description: "CCTV north exit 15:15–15:30", kind: "CCTV export", location: "Evidence locker 2", sha256: "9f2c…e1a0", restricted: true });
  const r1 = add("patrol_routes", N, { name: "External perimeter", checkpoints: 12, frequency: "Every 2 hours", instructions: "Check fire exits, bin store, loading bay shutters." }, { siteId: "site_msq" });
  add("patrol_routes", N, { name: "Car park levels 1–3", checkpoints: 9, frequency: "Every 3 hours" }, { siteId: "site_hpo" });
  add("patrol_tours", N, { route_id: r1, officer_name: "Aisha Khan", started_at: at(0, 9, 0), completed_at: at(0, 9, 32), missed: 0 }, { siteId: "site_msq", status: "completed", by: "user_aisha" });
  add("welfare_checks", N, { officer_name: "Ross Gallagher", due_at: new Date(now + 20 * 60e3).toISOString(), kind: "Lone worker" }, { siteId: "site_hpo" });
  add("welfare_checks", N, { officer_name: "Aisha Khan", due_at: at(0, 10), answered_at: at(0, 10, 2), kind: "Scheduled check" }, { siteId: "site_msq", status: "ok" });
  add("assets", N, { name: "Radio 4", kind: "Radio", serial: "MTP-0004", site_id_ref: "site_msq", holder: "Aisha Khan", next_check: date(30) }, { status: "issued" });
  add("assets", N, { name: "Body-worn camera 2", kind: "Body-worn camera", serial: "BWC-0002", site_id_ref: "site_msq", next_check: date(12) });
  add("assets", N, { name: "Defibrillator bag", kind: "First aid kit", serial: "AED-01", site_id_ref: "site_hpo", next_check: date(-3) }, { status: "repair" });
  const chAll = add("channels", N, { name: "All staff", kind: "Announcements", description: "Company news and urgent notices" }, { id: "ch_all" });
  const chMsq = add("channels", N, { name: "Merchant Square team", kind: "Site", description: "Day-to-day at Merchant Square" }, { id: "ch_msq" });
  add("messages", N, { channel_id: chAll, body: "Reminder: winter uniform from Monday. Collect jackets from the office.", author_name: "Morag Fraser" }, { when: at(-1, 9) });
  add("messages", N, { channel_id: chMsq, body: "Loading bay shutter is sticking again, facilities are aware.", author_name: "Aisha Khan" }, { by: "user_aisha", when: at(0, 6, 20) });
  add("messages", N, { channel_id: chMsq, body: "Thanks. I'll check it on my 10:00 patrol.", author_name: "Callum Reid" }, { by: "user_callum", when: at(0, 6, 31) });
  add("documents", N, { title: "Lone working policy", category: "Policy", version: 2, body: "Officers working alone check in every 60 minutes. Missed checks are escalated after 10 minutes.", requires_ack: true }, { status: "published" });
  add("documents", N, { title: "Radio procedure", category: "Procedure", version: 1, body: "Use call signs. Keep messages short. Priority traffic first." }, { status: "published" });
  add("licences", N, { employee_id: eAisha, kind: "SIA Door Supervisor", number: "1015 0000 0000 1234", expires_on: date(40), checked_on_register: true });
  add("licences", N, { employee_id: eRoss, kind: "SIA Security Guard", number: "1015 0000 0000 5678", expires_on: date(300), checked_on_register: true });
  add("licences", N, { employee_id: eCallum, kind: "First aid at work", expires_on: date(10) });
  add("licences", N, { employee_id: eJamie, kind: "SIA Door Supervisor", number: "1015 0000 0000 9012", expires_on: date(-5) });
  add("inspections", N, { inspected_on: date(-7), inspector: "Morag Fraser", score: 86, findings: "Good presentation. Occurrence book up to date.", actions: "Replace faded fire exit signage on level 2." }, { siteId: "site_msq" });
  add("risks", N, { title: "Crowding during late-night shopping", likelihood: "3 Possible", impact: "3 Serious", mitigation: "Second officer on the north mall from 17:00. Radio link with centre management.", owner_name: "Callum Reid", review_on: date(14) }, { siteId: "site_msq" });

  /* ---- Raven Security (synthetic, proves isolation) ---- */
  const cR = add("clients", R, { name: "Raven Logistics", contact_name: "Ewan Hart" }, { by: "user_dana" });
  add("sites", R, { name: "Raven HQ", code: "RHQ", client_id: cR }, { id: "site_rhq", by: "user_dana" });
  add("incidents", R, { title: "Gate left open overnight", category: "Trespass", severity: "Low", occurred_at: at(-1, 23), description: "Rear gate found open on patrol." }, { siteId: "site_rhq", by: "user_dana" });
  add("channels", R, { name: "Raven team", kind: "Team" }, { by: "user_dana" });
  return store;
}
