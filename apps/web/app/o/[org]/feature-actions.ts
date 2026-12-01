"use server";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, entityByKey, permKey, ROLES, scopeFor, type RoleKey } from "@occur/permissions";
import { checkUpload, inPeriod, invoiceFromHours, mondayOf, payTotals, addDays, ukParts } from "@occur/ops";
import { payLines } from "@/lib/payroll";
import { authMode } from "@/lib/env";
import { scanFile } from "@/lib/scan";
import { guard, repo, viewerFor } from "@/lib/session";
import { recordTarget } from "@/lib/target";

type State = { error?: string; ok?: string } | undefined;
const friendly = (err: unknown) =>
  err instanceof Error && !/not ?found|permission|row-level|violates|jwt/i.test(err.message) ? err.message : "That could not be done. You may not have access to it.";

/* ---------------- files ---------------- */
export async function uploadAttachment(org: string, key: string, entity: string, recordId: string, _p: State, form: FormData): Promise<State> {
  const e = entityByKey(entity);
  if (!e?.files || e.module !== key) return { error: "Files cannot be attached here." };
  const v = await viewerFor(org);
  const r = await repo();
  const row = await r.getRecord(v.org.id, e.key, recordId);
  if (!row || (!scopeFor(v.actor, permKey(e, "create")) && !scopeFor(v.actor, permKey(e, "manage")))) return { error: "You cannot attach files to this record." };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file to attach." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chk = checkUpload(file.name, file.size, bytes);
  if (!chk.ok) return { error: chk.error };
  const scan = await scanFile(bytes);
  if (scan.status === "blocked") return { error: "This file was blocked by the malware check and has not been saved." };
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  try {
    await r.addAttachment(v.org.id, { entity: e.key, recordId, fileName: chk.name, contentType: chk.type, bytes, sha256, scan });
    // Evidence keeps the file's fingerprint on the record itself, for the chain of custody.
    if (e.key === "evidence" && !row.data.sha256 && can(v.actor, permKey(e, "manage"), recordTarget(e, row))) await r.updateRecord(v.org.id, e.key, recordId, { sha256 }).catch(() => undefined);
  } catch (err) {
    return { error: friendly(err) };
  }
  revalidatePath(`/o/${org}/apps/${key}/${entity}/${recordId}`);
  return { ok: scan.status === "clean" ? `${chk.name} attached.` : `${chk.name} attached. It can be opened once the malware scan finishes.` };
}

/* ---------------- investigations ---------------- */
export async function setCaseInvestigator(org: string, caseId: string, form: FormData) {
  const v = await guard(org, "cases.assign");
  const membershipId = String(form.get("membership_id") ?? "");
  await (await repo()).setCaseAssignment(v.org.id, caseId, membershipId, form.get("assigned") === "1");
  revalidatePath(`/o/${org}/apps/investigations`, "layout");
  redirect(`/o/${org}/apps/investigations/cases/${caseId}?team=1`);
}

/* ---------------- payroll ---------------- */
export async function calculatePayRun(org: string, id: string, _p: State): Promise<State> {
  const e = entityByKey("pay_runs")!;
  const v = await guard(org, permKey(e, "manage"));
  const r = await repo();
  const run = await r.getRecord(v.org.id, "pay_runs", id);
  if (!run) return { error: "Pay run not found." };
  if (run.status !== "draft") return { error: "Only a draft pay run can be recalculated." };
  const { lines } = await payLines(v.org.id, run);
  const t = payTotals(lines);
  try {
    await r.updateRecord(v.org.id, "pay_runs", id, { hours: t.hours, gross: t.gross });
  } catch (err) {
    return { error: friendly(err) };
  }
  revalidatePath(`/o/${org}/apps/payroll`, "layout");
  return { ok: `Calculated from ${lines.length} ${lines.length === 1 ? "person's" : "people's"} approved hours: ${t.hours} hours, £${t.gross.toFixed(2)} gross.` };
}

/* ---------------- finance ---------------- */
export async function invoiceFromContract(org: string, contractId: string, _p: State, form: FormData): Promise<State> {
  const v = await guard(org, permKey(entityByKey("invoices")!, "create"));
  const r = await repo();
  const c = await r.getRecord(v.org.id, "contracts", contractId);
  if (!c) return { error: "Contract not found." };
  const from = String(form.get("period_start") ?? ""), to = String(form.get("period_end") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) return { error: "Choose a period that ends on or after it starts." };
  if (!c.data.site_id_ref) return { error: "Add the contract's site first, so the hours delivered there can be counted." };
  if (!c.data.charge_rate) return { error: "Add the contract's charge rate first." };
  const times = await r.listRecords(v.org.id, "time_entries", { siteId: String(c.data.site_id_ref), status: "approved", limit: 10000 });
  const calc = invoiceFromHours(times.filter((t) => t.data.clock_out && inPeriod(String(t.data.clock_in), from, to))
    .map((t) => ({ employeeId: String(t.data.employee_id ?? ""), clockIn: String(t.data.clock_in), clockOut: String(t.data.clock_out), breakMinutes: Number(t.data.break_minutes ?? 0) })), Number(c.data.charge_rate));
  if (!calc.entries) return { error: "There are no approved hours at this contract's site in that period." };
  let id: string;
  try {
    id = (await r.createRecord(v.org.id, "invoices", { data: { client_id: String(c.data.client_id), contract_id: c.id, period_start: from, period_end: to, hours: calc.hours, amount: calc.net, vat: calc.vat, total: calc.total } })).id;
  } catch (err) {
    return { error: friendly(err) };
  }
  revalidatePath(`/o/${org}/apps/finance`, "layout");
  redirect(`/o/${org}/apps/finance/invoices/${id}?saved=1`);
}

/* ---------------- scheduling ---------------- */
export async function publishWeek(org: string, form: FormData) {
  const v = await viewerFor(org);
  const r = await repo();
  const e = entityByKey("shifts")!;
  const week = mondayOf(String(form.get("week") ?? ukParts(new Date()).date));
  const site = String(form.get("site") ?? "");
  const end = addDays(week, 7);
  const drafts = (await r.listRecords(v.org.id, "shifts", { status: "draft", siteId: site || undefined, limit: 2000 }))
    .filter((s) => { const d = ukParts(String(s.data.starts_at)).date; return d >= week && d < end && can(v.actor, permKey(e, "manage"), recordTarget(e, s)); });
  for (const s of drafts) await r.setRecordStatus(v.org.id, "shifts", s.id, "published");
  revalidatePath(`/o/${org}/apps/scheduling`, "layout");
  redirect(`/o/${org}/apps/scheduling?week=${week}${site ? `&site=${site}` : ""}&published=${drafts.length}`);
}

/* ---------------- people ---------------- */
export async function inviteMember(org: string, _p: State, form: FormData): Promise<State> {
  const v = await guard(org, "users.manage");
  const r = await repo();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 320) return { error: "Enter a valid email address." };
  const role = String(form.get("role") ?? "") as RoleKey;
  if (!(ROLES as readonly string[]).includes(role)) return { error: "Choose a role." };
  const siteIds = form.getAll("site_ids").map(String).filter(Boolean);
  const clientId = role.startsWith("client_") ? String(form.get("client_id") ?? "") || null : null;
  if (role.startsWith("client_") && !clientId) return { error: "Choose which client this person belongs to." };
  const employeeId = String(form.get("employee_id") ?? "") || null;
  const sites = new Set((await r.sites(v.org.id)).map((s) => s.id));
  if (siteIds.some((s) => !sites.has(s))) return { error: "Choose sites from the list." };

  let clerkInvitationId: string | null = null;
  if (authMode === "clerk") {
    try {
      const { auth, clerkClient } = await import("@clerk/nextjs/server");
      const a = await auth();
      if (!a.orgId) return { error: "Open your company first, then send the invitation." };
      const inv = await (await clerkClient()).organizations.createOrganizationInvitation({
        organizationId: a.orgId, emailAddress: email, inviterUserId: a.userId ?? undefined,
        role: role === "owner" || role === "company_admin" ? "org:admin" : "org:member",
        redirectUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/sign-up`,
        publicMetadata: { occurRoles: [role] },
      });
      clerkInvitationId = inv.id;
    } catch (err) {
      return { error: `Clerk could not send the invitation: ${err instanceof Error ? err.message : "unknown error"}` };
    }
  }
  try {
    await r.createInvitation(v.org.id, { email, roles: [role], siteIds, clientId, employeeId, clerkInvitationId });
  } catch (err) {
    return { error: friendly(err) };
  }
  revalidatePath(`/o/${org}/control/users`);
  if (employeeId) revalidatePath(`/o/${org}/apps/workforce/employees/${employeeId}`);
  return { ok: authMode === "clerk" ? `Invitation emailed to ${email}.` : `Invitation created for ${email}. Open its link below to join as them.` };
}

export async function revokeInvite(org: string, id: string) {
  const v = await guard(org, "users.manage");
  const r = await repo();
  const inv = (await r.invitations(v.org.id)).find((i) => i.id === id);
  if (authMode === "clerk" && inv?.clerkInvitationId) {
    const { auth, clerkClient } = await import("@clerk/nextjs/server");
    const a = await auth();
    if (a.orgId) await (await clerkClient()).organizations.revokeOrganizationInvitation({ organizationId: a.orgId, invitationId: inv.clerkInvitationId, requestingUserId: a.userId ?? undefined }).catch(() => undefined);
  }
  await r.revokeInvitation(v.org.id, id);
  revalidatePath(`/o/${org}/control/users`);
  redirect(`/o/${org}/control/users?revoked=1`);
}

/* ---------------- client portal ---------------- */
export async function portalEnquiry(org: string, _p: State, form: FormData): Promise<State> {
  const v = await guard(org, "client.portal.enquire");
  const subject = String(form.get("subject") ?? "").trim(), body = String(form.get("body") ?? "").trim();
  if (!subject || !body) return { error: "Add a subject and the details." };
  if (subject.length > 500 || body.length > 20000) return { error: "That is too long." };
  let ref: string;
  try {
    ref = await (await repo()).raiseEnquiry(v.org.id, subject, body);
  } catch (err) {
    return { error: friendly(err) };
  }
  revalidatePath(`/o/${org}/portal`);
  return { ok: `Sent as ${ref}. We will reply here.` };
}
