/**
 * OCCUR domain model: every record type in the 20 modules, as data.
 * One definition drives the SQL (tables, RLS, audit, reference numbers — `pnpm gen:sql`),
 * the permission catalogue (<entity>.read / .create / .manage), server validation and the screens.
 * The occurrence book and branding have hand-written SQL because of their integrity rules.
 */
import type { RoleKey, Scope } from "./roles.ts";

export type FieldType = "text" | "longtext" | "email" | "phone" | "number" | "money" | "date" | "datetime" | "select" | "ref" | "boolean";

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** Show as a column in lists. */
  list?: boolean;
  options?: readonly string[];
  /** Target entity for ref fields. */
  ref?: string;
  hint?: string;
}

export interface StatusDef {
  key: string;
  label: string;
  tone?: "ok" | "warn" | "brand" | "neutral" | "danger";
  /** Statuses this one can move to. */
  to?: readonly string[];
}

type Grant = Partial<Record<RoleKey, Scope>>;

export interface EntityDef {
  key: string;            // table name, plural snake_case
  module: string;         // module key
  singular: string;
  plural: string;
  /** Field used as the record's title. */
  title: string;
  fields: readonly FieldDef[];
  statuses?: readonly StatusDef[];
  /** Human reference, e.g. INC → INC-2026-0001. */
  refPrefix?: string;
  /** Has a site_id column; site-scoped roles only see their sites. */
  siteScoped?: boolean;
  read: Grant;
  create: Grant;
  manage: Grant;
  /** Table already exists in a hand-written migration (only extra columns are added). */
  existing?: boolean;
  /** Permission keys to use instead of the generated ones. */
  perms?: { read?: string; create?: string; manage?: string };
  /**
   * How a record links to investigation cases, for the "case" scope:
   * self (it is a case), a field holding the case id, or cases that point at it (cases.incident_id).
   */
  caseLink?: { self: true } | { field: string } | { from: { entity: string; field: string } };
  /** People can attach files (photos, documents, evidence) to these records. */
  files?: boolean;
}

/* ---------- grant presets ---------- */
const ADM: Grant = { owner: "org", company_admin: "org" };
const MGMT: Grant = { ...ADM, operations_manager: "org" };
const SUP: Grant = { ...MGMT, supervisor: "site" };
const STAFF: Grant = { ...SUP, officer: "site" };
const STAFF_ALL: Grant = { ...MGMT, supervisor: "org", investigator: "org", officer: "org" };
const INV: Grant = { ...MGMT, investigator: "case" };

const f = (key: string, label: string, type: FieldType, extra: Partial<FieldDef> = {}): FieldDef => ({ key, label, type, ...extra });
const opts = (key: string, label: string, options: readonly string[], extra: Partial<FieldDef> = {}) => f(key, label, "select", { options, ...extra });
const ref = (key: string, label: string, target: string, extra: Partial<FieldDef> = {}) => f(key, label, "ref", { ref: target, ...extra });

const flow = (...s: [string, string, StatusDef["tone"]?, string[]?][]): StatusDef[] => s.map(([key, label, tone, to]) => ({ key, label, tone, to }));

export const ENTITIES: readonly EntityDef[] = [
  /* ---------------- Sites ---------------- */
  {
    key: "sites", module: "sites", singular: "Site", plural: "Sites", title: "name", existing: true,
    perms: { read: "sites.read", create: "sites.manage", manage: "sites.manage" },
    fields: [f("name", "Name", "text", { required: true, list: true }), f("code", "Code", "text", { list: true }), f("address", "Address", "longtext", { list: true }),
      ref("client_id", "Client", "clients", { list: true }), f("access_notes", "Access and keyholding", "longtext"), f("emergency_contact", "Emergency contact", "phone")],
    read: { ...STAFF, investigator: "org" }, create: MGMT, manage: MGMT,
  },
  {
    key: "posts", module: "sites", singular: "Post", plural: "Posts", title: "name", siteScoped: true,
    fields: [f("name", "Post", "text", { required: true, list: true }), f("hours", "Hours", "text", { list: true, hint: "For example 08:00–20:00" }),
      opts("licence", "Licence needed", ["Door supervision", "Security guarding", "CCTV", "Close protection", "None"], { list: true }), f("duties", "Duties", "longtext")],
    read: STAFF, create: MGMT, manage: MGMT,
  },
  {
    key: "site_instructions", module: "sites", singular: "Site instruction", plural: "Site instructions", title: "title", siteScoped: true,
    fields: [f("title", "Title", "text", { required: true, list: true }), f("version", "Version", "number", { list: true }), f("body", "Instruction", "longtext", { required: true })],
    statuses: flow(["draft", "Draft", "neutral", ["published"]], ["published", "Published", "ok", ["withdrawn"]], ["withdrawn", "Withdrawn", "warn"]),
    read: STAFF, create: SUP, manage: SUP, files: true,
  },

  /* ---------------- Clients, contracts, finance ---------------- */
  {
    key: "clients", module: "clients", singular: "Client", plural: "Clients", title: "name",
    fields: [f("name", "Name", "text", { required: true, list: true }), f("contact_name", "Main contact", "text", { list: true }), f("email", "Email", "email", { list: true }),
      f("phone", "Phone", "phone"), f("address", "Address", "longtext"), f("portal_enabled", "Client portal on", "boolean", { list: true })],
    statuses: flow(["active", "Active", "ok", ["inactive"]], ["inactive", "Inactive", "neutral", ["active"]]),
    read: { ...MGMT, supervisor: "org" }, create: MGMT, manage: MGMT,
  },
  {
    key: "enquiries", module: "clients", singular: "Enquiry", plural: "Enquiries", title: "subject", refPrefix: "ENQ",
    fields: [ref("client_id", "Client", "clients", { required: true, list: true }), f("subject", "Subject", "text", { required: true, list: true }), f("body", "Details", "longtext", { required: true }), f("answer", "Answer", "longtext")],
    statuses: flow(["open", "Open", "warn", ["answered"]], ["answered", "Answered", "ok", ["open"]]),
    read: { ...MGMT, supervisor: "org" }, create: MGMT, manage: MGMT,
  },
  {
    key: "contracts", module: "contracts", singular: "Contract", plural: "Contracts", title: "title", refPrefix: "CON",
    fields: [f("title", "Title", "text", { required: true, list: true }), ref("client_id", "Client", "clients", { required: true, list: true }), ref("site_id_ref", "Site", "sites", { list: true }),
      f("start_date", "Start", "date", { required: true, list: true }), f("end_date", "End", "date"), f("weekly_hours", "Contracted hours a week", "number", { list: true }),
      f("charge_rate", "Charge rate per hour", "money"), f("service_levels", "Service levels", "longtext")],
    statuses: flow(["draft", "Draft", "neutral", ["active"]], ["active", "Active", "ok", ["ended"]], ["ended", "Ended", "neutral"]),
    read: MGMT, create: MGMT, manage: MGMT, files: true,
  },
  {
    key: "invoices", module: "finance", singular: "Invoice", plural: "Invoices", title: "reference", refPrefix: "INV",
    fields: [ref("client_id", "Client", "clients", { required: true, list: true }), ref("contract_id", "Contract", "contracts"), f("period_start", "Period from", "date", { required: true, list: true }),
      f("period_end", "Period to", "date", { required: true }), f("hours", "Hours delivered", "number", { list: true }), f("amount", "Amount (before VAT)", "money", { required: true, list: true }),
      f("vat", "VAT", "money"), f("total", "Total", "money")],
    statuses: flow(["draft", "Draft", "neutral", ["sent"]], ["sent", "Sent", "brand", ["paid", "overdue"]], ["overdue", "Overdue", "danger", ["paid"]], ["paid", "Paid", "ok"]),
    read: ADM, create: ADM, manage: ADM,
  },
  {
    key: "budgets", module: "finance", singular: "Labour budget", plural: "Labour budgets", title: "month", siteScoped: true,
    fields: [f("month", "Month", "date", { required: true, list: true }), f("budget_hours", "Budget hours", "number", { list: true }), f("budget_cost", "Budget cost", "money", { list: true }), f("notes", "Notes", "longtext")],
    read: MGMT, create: MGMT, manage: MGMT,
  },

  /* ---------------- Workforce ---------------- */
  {
    key: "employees", module: "workforce", singular: "Employee", plural: "Employees", title: "full_name",
    fields: [f("full_name", "Full name", "text", { required: true, list: true }), f("email", "Email", "email", { list: true }), f("phone", "Phone", "phone"),
      f("job_title", "Job title", "text", { list: true }), opts("employment", "Employment", ["Full time", "Part time", "Zero hours", "Contractor"], { list: true }),
      f("start_date", "Start date", "date"), f("hourly_rate", "Hourly pay rate", "money", { hint: "Leave empty to use the base rate pay rule" }), f("user_id", "Sign-in account", "text", { hint: "Linked automatically when they accept their invitation" }), f("notes", "Notes", "longtext")],
    statuses: flow(["active", "Active", "ok", ["leaver"]], ["leaver", "Leaver", "neutral", ["active"]]),
    read: { ...MGMT, supervisor: "org" }, create: MGMT, manage: MGMT,
  },
  {
    key: "leave_requests", module: "workforce", singular: "Leave request", plural: "Leave and absence", title: "leave_type",
    fields: [opts("leave_type", "Type", ["Annual leave", "Sickness", "Compassionate", "Training", "Unpaid"], { required: true, list: true }),
      f("start_date", "From", "date", { required: true, list: true }), f("end_date", "To", "date", { required: true, list: true }), f("reason", "Notes", "longtext"), f("decision_note", "Decision note", "text")],
    statuses: flow(["requested", "Requested", "warn", ["approved", "declined"]], ["approved", "Approved", "ok", ["cancelled"]], ["declined", "Declined", "danger"], ["cancelled", "Cancelled", "neutral"]),
    read: { ...MGMT, supervisor: "org", officer: "own" }, create: { ...MGMT, supervisor: "org", officer: "own" }, manage: { ...MGMT, supervisor: "org" },
  },
  {
    key: "reviews", module: "workforce", singular: "Performance note", plural: "Performance", title: "summary",
    fields: [ref("employee_id", "Employee", "employees", { required: true, list: true }), opts("kind", "Type", ["Commendation", "Probation review", "Annual review", "Concern"], { list: true }),
      f("summary", "Summary", "text", { required: true, list: true }), f("details", "Details", "longtext")],
    read: MGMT, create: { ...MGMT, supervisor: "org" }, manage: MGMT,
  },

  /* ---------------- Scheduling, attendance, payroll ---------------- */
  {
    key: "shifts", module: "scheduling", singular: "Shift", plural: "Shifts", title: "post", siteScoped: true,
    fields: [f("post", "Post", "text", { required: true, list: true }), ref("employee_id", "Officer", "employees", { list: true, hint: "Leave empty to make it an open shift" }),
      f("starts_at", "Starts", "datetime", { required: true, list: true }), f("ends_at", "Ends", "datetime", { required: true, list: true }), f("notes", "Notes", "longtext")],
    statuses: flow(["draft", "Draft", "neutral", ["published"]], ["published", "Published", "ok", ["cancelled"]], ["cancelled", "Cancelled", "danger"]),
    read: STAFF, create: SUP, manage: SUP,
  },
  {
    key: "swap_requests", module: "scheduling", singular: "Swap or cover request", plural: "Swaps and cover", title: "reason",
    fields: [ref("shift_id", "Shift", "shifts", { required: true, list: true }), opts("kind", "Request", ["Swap", "Cover needed", "Pick up open shift"], { required: true, list: true }), f("reason", "Reason", "text", { required: true, list: true })],
    statuses: flow(["requested", "Requested", "warn", ["approved", "declined"]], ["approved", "Approved", "ok"], ["declined", "Declined", "danger"]),
    read: { ...SUP, officer: "own" }, create: { ...SUP, officer: "own" }, manage: SUP,
  },
  {
    key: "time_entries", module: "attendance", singular: "Time record", plural: "Timesheets", title: "clock_in", siteScoped: true,
    fields: [ref("employee_id", "Officer", "employees", { list: true }), ref("shift_id", "Shift", "shifts"), f("clock_in", "Clocked in", "datetime", { required: true, list: true }),
      f("clock_out", "Clocked out", "datetime", { list: true }), f("break_minutes", "Unpaid break (minutes)", "number"), opts("method", "Method", ["Phone", "Browser", "Supervisor"], { list: true }), f("exception", "Exception", "text", { list: true })],
    statuses: flow(["open", "On duty", "brand", ["submitted"]], ["submitted", "To approve", "warn", ["approved", "queried"]], ["queried", "Queried", "danger", ["approved"]], ["approved", "Approved", "ok"]),
    read: { ...SUP, officer: "own" }, create: { ...SUP, officer: "site" }, manage: SUP,
  },
  {
    key: "pay_rates", module: "payroll", singular: "Pay rule", plural: "Pay rules", title: "name",
    fields: [f("name", "Name", "text", { required: true, list: true }), opts("applies_to", "Applies to", ["Base rate", "Night", "Weekend", "Bank holiday", "Overtime", "Site premium"], { list: true }),
      f("rate", "Rate per hour", "money", { list: true, hint: "Base rate: pay per hour. Site premium: extra per hour" }), f("multiplier", "Multiplier", "number", { list: true, hint: "For example 1.5 for time and a half" }),
      ref("site_id_ref", "Site (premiums only)", "sites")],
    read: ADM, create: ADM, manage: ADM,
  },
  {
    key: "pay_runs", module: "payroll", singular: "Pay run", plural: "Pay runs", title: "reference", refPrefix: "PAY",
    fields: [f("period_start", "Period from", "date", { required: true, list: true }), f("period_end", "Period to", "date", { required: true, list: true }),
      f("hours", "Approved hours", "number", { list: true, hint: "Filled in by Calculate" }), f("gross", "Gross pay", "money", { list: true, hint: "Filled in by Calculate" }),
      opts("bank_holidays", "Bank holidays", ["Scotland", "England and Wales"]), f("overtime_after", "Overtime after (hours a week)", "number"), opts("export_to", "Export to", ["Sage", "Xero", "BrightPay", "CSV"])],
    statuses: flow(["draft", "Draft", "neutral", ["approved"]], ["approved", "Approved", "brand", ["exported"]], ["exported", "Exported", "ok"]),
    read: ADM, create: ADM, manage: ADM,
  },
  {
    key: "vacancies", module: "recruitment", singular: "Vacancy", plural: "Vacancies", title: "title",
    fields: [f("title", "Title", "text", { required: true, list: true }), ref("site_id_ref", "Site", "sites", { list: true }), opts("licence", "Licence needed", ["Door supervision", "Security guarding", "CCTV", "None"], { list: true }),
      f("positions", "Positions", "number", { list: true }), f("description", "Description", "longtext")],
    statuses: flow(["open", "Open", "ok", ["closed"]], ["closed", "Closed", "neutral", ["open"]]),
    read: MGMT, create: MGMT, manage: MGMT,
  },
  {
    key: "applicants", module: "recruitment", singular: "Applicant", plural: "Applicants", title: "full_name",
    fields: [ref("vacancy_id", "Vacancy", "vacancies", { required: true, list: true }), f("full_name", "Full name", "text", { required: true, list: true }), f("email", "Email", "email", { list: true }),
      f("phone", "Phone", "phone"), f("sia_licence", "SIA licence number", "text"), f("bs7858_id", "BS 7858: identity checked", "boolean"), f("bs7858_history", "BS 7858: 5-year history checked", "boolean"),
      f("bs7858_dbs", "BS 7858: criminality check", "boolean"), f("bs7858_rtw", "Right to work checked", "boolean")],
    statuses: flow(["applied", "Applied", "neutral", ["screening", "rejected"]], ["screening", "Screening", "brand", ["vetting", "rejected"]], ["vetting", "BS 7858 vetting", "warn", ["offered", "rejected"]],
      ["offered", "Offered", "brand", ["hired", "rejected"]], ["hired", "Hired", "ok"], ["rejected", "Not progressed", "neutral"]),
    read: MGMT, create: MGMT, manage: MGMT,
  },

  /* ---------------- Operations ---------------- */
  {
    key: "handovers", module: "operations", singular: "Handover", plural: "Handovers", title: "summary", siteScoped: true,
    fields: [f("summary", "Summary", "text", { required: true, list: true }), f("from_name", "Handed over by", "text", { list: true }), f("to_name", "Taken over by", "text", { list: true }),
      f("keys_radios", "Keys and radios", "text"), f("notes", "Open issues", "longtext")],
    statuses: flow(["open", "Waiting", "warn", ["acknowledged"]], ["acknowledged", "Acknowledged", "ok"]),
    read: STAFF, create: STAFF, manage: STAFF, files: true,
  },
  {
    key: "incidents", module: "incidents", singular: "Incident", plural: "Incidents", title: "title", refPrefix: "INC", siteScoped: true,
    fields: [f("title", "Title", "text", { required: true, list: true }), opts("category", "Category", ["Theft", "Violence or threats", "Anti-social behaviour", "Medical", "Fire", "Damage", "Trespass", "Other"], { required: true, list: true }),
      opts("severity", "Severity", ["Low", "Medium", "High", "Critical"], { required: true, list: true }), f("occurred_at", "Happened", "datetime", { required: true, list: true }),
      f("description", "What happened", "longtext", { required: true }), f("action_taken", "Action taken", "longtext"), f("police_ref", "Police reference", "text"), f("client_summary", "Summary for the client", "longtext")],
    statuses: flow(["open", "Open", "warn", ["under_review"]], ["under_review", "Under review", "brand", ["closed", "open"]], ["closed", "Closed", "ok"]),
    read: { ...SUP, investigator: "case", officer: "own" }, create: STAFF, manage: SUP,
    caseLink: { from: { entity: "cases", field: "incident_id" } }, files: true,
  },
  {
    key: "cases", module: "investigations", singular: "Case", plural: "Cases", title: "title", refPrefix: "CASE",
    fields: [f("title", "Title", "text", { required: true, list: true }), ref("incident_id", "Linked incident", "incidents", { list: true }), f("lead", "Lead investigator", "text", { list: true }),
      f("scope", "Scope", "longtext"), f("findings", "Findings", "longtext")],
    statuses: flow(["open", "Open", "warn", ["closed"]], ["closed", "Closed", "ok", ["open"]]),
    read: INV, create: MGMT, manage: INV, caseLink: { self: true }, files: true,
  },
  {
    key: "evidence", module: "investigations", singular: "Evidence item", plural: "Evidence", title: "description",
    fields: [ref("case_id", "Case", "cases", { required: true, list: true }), f("description", "Description", "text", { required: true, list: true }), opts("kind", "Type", ["Photo", "Video", "CCTV export", "Document", "Statement", "Physical item"], { list: true }),
      f("location", "Stored at", "text"), f("sha256", "File fingerprint (SHA-256)", "text"), f("restricted", "Restricted", "boolean", { list: true })],
    read: INV, create: INV, manage: INV, caseLink: { field: "case_id" }, files: true,
  },
  {
    key: "patrol_routes", module: "patrols", singular: "Patrol route", plural: "Routes", title: "name", siteScoped: true,
    fields: [f("name", "Route", "text", { required: true, list: true }), f("checkpoints", "Checkpoints", "number", { list: true }), f("frequency", "How often", "text", { list: true }), f("instructions", "Instructions", "longtext")],
    read: STAFF, create: SUP, manage: SUP,
  },
  {
    key: "patrol_tours", module: "patrols", singular: "Patrol", plural: "Patrols", title: "started_at", siteScoped: true,
    fields: [ref("route_id", "Route", "patrol_routes", { required: true, list: true }), f("officer_name", "Officer", "text", { list: true }), f("started_at", "Started", "datetime", { required: true, list: true }),
      f("completed_at", "Finished", "datetime"), f("missed", "Checkpoints missed", "number", { list: true }), f("notes", "Notes", "longtext")],
    statuses: flow(["in_progress", "In progress", "brand", ["completed", "incomplete"]], ["completed", "Completed", "ok"], ["incomplete", "Incomplete", "danger"]),
    read: STAFF, create: STAFF, manage: SUP,
  },
  {
    key: "welfare_checks", module: "welfare", singular: "Welfare check", plural: "Welfare checks", title: "officer_name", siteScoped: true,
    fields: [f("officer_name", "Officer", "text", { required: true, list: true }), f("due_at", "Due", "datetime", { required: true, list: true }), f("answered_at", "Answered", "datetime", { list: true }),
      opts("kind", "Type", ["Scheduled check", "SOS", "Lone worker"], { list: true }), f("notes", "Notes", "longtext")],
    statuses: flow(["due", "Due", "warn", ["ok", "missed"]], ["ok", "OK", "ok"], ["missed", "Missed", "danger", ["escalated", "ok"]], ["escalated", "Escalated", "danger", ["ok"]]),
    read: STAFF, create: STAFF, manage: STAFF,
  },
  {
    key: "assets", module: "assets", singular: "Asset", plural: "Assets", title: "name",
    fields: [f("name", "Name", "text", { required: true, list: true }), opts("kind", "Type", ["Radio", "Keys", "Body-worn camera", "Vehicle", "Phone", "First aid kit", "Other"], { required: true, list: true }),
      f("serial", "Serial or tag", "text", { list: true }), ref("site_id_ref", "Kept at", "sites", { list: true }), f("holder", "Issued to", "text", { list: true }), f("next_check", "Next check", "date")],
    statuses: flow(["available", "Available", "ok", ["issued", "repair"]], ["issued", "Issued", "brand", ["available", "lost"]], ["repair", "In repair", "warn", ["available"]], ["lost", "Lost", "danger", ["available"]]),
    read: { ...SUP, officer: "org" }, create: MGMT, manage: SUP,
  },

  /* ---------------- Communications ---------------- */
  {
    key: "channels", module: "connect", singular: "Channel", plural: "Channels", title: "name",
    fields: [f("name", "Name", "text", { required: true, list: true }), opts("kind", "Type", ["Team", "Site", "Department", "Announcements"], { list: true }), f("description", "Description", "text", { list: true })],
    read: STAFF_ALL, create: { ...MGMT, supervisor: "org" }, manage: MGMT,
  },
  {
    key: "messages", module: "connect", singular: "Message", plural: "Messages", title: "body",
    fields: [ref("channel_id", "Channel", "channels", { required: true, list: true }), f("body", "Message", "longtext", { required: true, list: true }), f("author_name", "From", "text", { list: true })],
    read: STAFF_ALL, create: STAFF_ALL, manage: MGMT,
  },
  {
    key: "documents", module: "documents", singular: "Document", plural: "Documents", title: "title",
    fields: [f("title", "Title", "text", { required: true, list: true }), opts("category", "Category", ["Policy", "Procedure", "Announcement", "Form", "Training"], { required: true, list: true }),
      f("version", "Version", "number", { list: true }), f("body", "Content", "longtext", { required: true }), f("requires_ack", "Staff must confirm they have read it", "boolean", { list: true })],
    statuses: flow(["draft", "Draft", "neutral", ["published"]], ["published", "Published", "ok", ["archived"]], ["archived", "Archived", "neutral"]),
    read: STAFF_ALL, create: SUP, manage: MGMT, files: true,
  },

  /* ---------------- Compliance ---------------- */
  {
    key: "licences", module: "compliance", singular: "Licence or qualification", plural: "Licences and training", title: "number",
    fields: [ref("employee_id", "Employee", "employees", { required: true, list: true }), opts("kind", "Type", ["SIA Door Supervisor", "SIA Security Guard", "SIA CCTV", "SIA Close Protection", "First aid at work", "Fire marshal", "Other training"], { required: true, list: true }),
      f("number", "Number", "text", { list: true }), f("expires_on", "Expires", "date", { required: true, list: true }), f("checked_on_register", "Checked on the SIA register", "boolean", { list: true })],
    read: { ...MGMT, supervisor: "org" }, create: MGMT, manage: MGMT, files: true,
  },
  {
    key: "inspections", module: "compliance", singular: "Site inspection", plural: "Inspections", title: "inspected_on", siteScoped: true,
    fields: [f("inspected_on", "Date", "date", { required: true, list: true }), f("inspector", "Inspector", "text", { list: true }), f("score", "Score (0–100)", "number", { list: true }), f("findings", "Findings", "longtext"), f("actions", "Actions", "longtext")],
    statuses: flow(["open", "Actions open", "warn", ["closed"]], ["closed", "Closed", "ok"]),
    read: SUP, create: SUP, manage: MGMT, files: true,
  },
  {
    key: "risks", module: "compliance", singular: "Risk", plural: "Risk register", title: "title", siteScoped: true,
    fields: [f("title", "Risk", "text", { required: true, list: true }), opts("likelihood", "Likelihood", ["1 Rare", "2 Unlikely", "3 Possible", "4 Likely", "5 Almost certain"], { list: true }),
      opts("impact", "Impact", ["1 Minor", "2 Moderate", "3 Serious", "4 Major", "5 Severe"], { list: true }), f("mitigation", "Controls", "longtext"), f("owner_name", "Owner", "text", { list: true }), f("review_on", "Review by", "date")],
    statuses: flow(["open", "Open", "warn", ["mitigated"]], ["mitigated", "Mitigated", "brand", ["closed", "open"]], ["closed", "Closed", "ok"]),
    read: { ...SUP, officer: "site" }, create: SUP, manage: MGMT,
  },
];

export const entityByKey = (k: string) => ENTITIES.find((e) => e.key === k);
export const entitiesFor = (module: string) => ENTITIES.filter((e) => e.module === module);
export const permKey = (e: EntityDef, action: "read" | "create" | "manage") => e.perms?.[action] ?? `${e.key}.${action}`;
