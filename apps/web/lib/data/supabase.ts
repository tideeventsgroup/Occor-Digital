import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { normalise, type BrandConfig } from "@occur/branding";
import { entityByKey, type EntityDef, type RoleKey } from "@occur/permissions";
import { adminClient } from "./admin";
import type { AppAccess, Attachment, Category, Entry, Invitation, Member, PortalData, RecordRow, Repository } from "./types";

/**
 * Supabase implementation. Every call runs as the signed-in user: the Clerk session token
 * is passed to Supabase (third-party auth), so RLS policies and RPC checks apply.
 * The service-role key is never used here.
 */
export function supabaseRepo(getToken: () => Promise<string | null>, me: string): Repository {
  const sb: SupabaseClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    accessToken: async () => (await getToken()) ?? null,
    auth: { persistSession: false },
  });
  const must = <T,>(r: { data: T | null; error: { message: string } | null }): T => {
    if (r.error) throw new Error(r.error.message);
    return r.data as T;
  };
  const toEntry = (e: any): Entry => ({
    id: e.id, bookId: e.book_id, siteId: e.site_id, entryNo: e.entry_no, category: e.category, body: e.body,
    occurredAt: e.occurred_at, recordedAt: e.recorded_at, authorUserId: e.author_user_id, authorName: e.author_name,
    contentHash: e.content_hash, chainHash: e.chain_hash,
    amendments: e.occurrence_entry_amendments?.[0]?.count ?? 0,
    reviewed: (e.occurrence_entry_reviews?.[0]?.count ?? 0) > 0,
  });
  const toMember = (m: any): Member => ({
    id: m.id, organisationId: m.organisation_id, userId: m.user_id, name: m.display_name, email: m.email,
    roles: m.roles, status: m.status, siteIds: (m.site_assignments ?? []).map((s: any) => s.site_id),
    clientId: m.client_id ?? null, caseIds: (m.case_assignments ?? []).map((c: any) => c.case_id),
  });
  const toAtt = (a: any): Attachment => ({
    id: a.id, entity: a.entity, recordId: a.record_id, fileName: a.file_name, contentType: a.content_type, sizeBytes: a.size_bytes,
    sha256: a.sha256, scanStatus: a.scan_status, scanner: a.scanner, uploadedByName: a.uploaded_by_name, createdAt: a.created_at,
  });
  const toInv = (i: any): Invitation => ({
    id: i.id, email: i.email, roles: i.roles, siteIds: i.site_ids ?? [], clientId: i.client_id, employeeId: i.employee_id, status: i.status, clerkInvitationId: i.clerk_invitation_id,
    invitedByName: i.invited_by_name, createdAt: i.created_at, acceptedAt: i.accepted_at,
  });

  return {
    async orgsForUser(userId) {
      const rows = must(await sb.from("memberships").select("organisations(id, slug, name)").eq("user_id", userId).eq("status", "active"));
      return (rows as any[]).map((r) => r.organisations).filter(Boolean);
    },
    async orgBySlug(slug) {
      return must(await sb.from("organisations").select("id, slug, name").eq("slug", slug).maybeSingle());
    },
    async membership(orgId, userId) {
      const m = must(await sb.from("memberships").select("*, site_assignments(site_id), case_assignments(case_id)").eq("organisation_id", orgId).eq("user_id", userId).maybeSingle()) as any;
      if (!m) return null;
      const mem = toMember(m);
      if (mem.clientId) mem.siteIds = ((must(await sb.from("sites").select("id").eq("organisation_id", orgId).eq("client_id", mem.clientId)) as any[]) ?? []).map((x) => x.id);
      return mem;
    },
    async members(orgId) {
      return (must(await sb.from("memberships").select("*, site_assignments(site_id)").eq("organisation_id", orgId).order("display_name")) as any[]).map(toMember);
    },
    async sites(orgId) {
      return must(await sb.from("sites").select("id, name, code").eq("organisation_id", orgId).order("name"));
    },

    async books(orgId) {
      const rows = must(await sb.from("occurrence_books").select("id, site_id, name, next_entry_no, sites(name)").eq("organisation_id", orgId).order("name"));
      return (rows as any[]).map((b) => ({ id: b.id, siteId: b.site_id, siteName: b.sites?.name ?? "", name: b.name, nextEntryNo: b.next_entry_no }));
    },
    async entries(orgId, bookId) {
      const rows = must(await sb.from("occurrence_entries")
        .select("*, occurrence_entry_amendments(count), occurrence_entry_reviews(count)")
        .eq("organisation_id", orgId).eq("book_id", bookId).order("entry_no", { ascending: false }).limit(200));
      return (rows as any[]).map(toEntry);
    },
    async entry(orgId, entryId) {
      const e = must(await sb.from("occurrence_entries").select("*, occurrence_entry_amendments(count), occurrence_entry_reviews(count)")
        .eq("organisation_id", orgId).eq("id", entryId).maybeSingle());
      if (!e) return null;
      const am = must(await sb.from("occurrence_entry_amendments").select("id, reason, body, author_name, created_at").eq("entry_id", entryId).order("created_at"));
      const rv = must(await sb.from("occurrence_entry_reviews").select("id, reviewer_name, comment, created_at").eq("entry_id", entryId).order("created_at"));
      return {
        entry: toEntry(e),
        amendments: (am as any[]).map((a) => ({ id: a.id, reason: a.reason, body: a.body, authorName: a.author_name, createdAt: a.created_at })),
        reviews: (rv as any[]).map((r) => ({ id: r.id, reviewerName: r.reviewer_name, comment: r.comment, createdAt: r.created_at })),
      };
    },
    async submitEntry(_orgId, { bookId, category, body, occurredAt }) {
      const e = must(await sb.rpc("submit_occurrence_entry", { p_book: bookId, p_category: category satisfies Category, p_body: body, p_occurred_at: occurredAt }));
      return toEntry(e);
    },
    async amendEntry(_orgId, entryId, { reason, body }) {
      must(await sb.rpc("amend_occurrence_entry", { p_entry: entryId, p_reason: reason, p_body: body }));
    },
    async reviewEntry(_orgId, entryId, comment) {
      must(await sb.rpc("review_occurrence_entry", { p_entry: entryId, p_comment: comment ?? null }));
    },
    async verifyChain(_orgId, bookId) {
      return Boolean(must(await sb.rpc("verify_occurrence_chain", { p_book: bookId })));
    },

    async branding(orgId) {
      return normalise(must(await sb.rpc("current_branding", { org: orgId })));
    },
    async brandingAdmin(orgId) {
      const b = must(await sb.from("org_branding").select("*").eq("organisation_id", orgId).maybeSingle()) as any;
      const h = must(await sb.from("org_branding_history").select("version, published_at, published_by").eq("organisation_id", orgId).order("version", { ascending: false }).limit(20));
      return {
        published: normalise(b?.published), draft: b?.draft ? normalise(b.draft) : null, version: b?.version ?? 0, publishedAt: b?.published_at,
        history: (h as any[]).map((x) => ({ version: x.version, publishedAt: x.published_at, publishedBy: x.published_by })),
      };
    },
    async saveBrandingDraft(orgId, cfg: BrandConfig) { must(await sb.rpc("save_branding_draft", { org: orgId, cfg: normalise(cfg) })); },
    async discardBrandingDraft(orgId) { must(await sb.rpc("save_branding_draft", { org: orgId, cfg: null })); },
    async publishBranding(orgId) { return must(await sb.rpc("publish_branding", { org: orgId })) as number; },
    async restoreBranding(orgId, version) { must(await sb.rpc("restore_branding", { org: orgId, p_version: version })); },

    async appAccess(orgId) {
      const rows = must(await sb.from("app_access").select("app_key, role_key, enabled").eq("organisation_id", orgId)) as any[];
      const out: AppAccess = {};
      for (const r of rows) (out[r.app_key] ??= {})[r.role_key as RoleKey] = r.enabled;
      return out;
    },
    async setAppAccess(orgId, appKey, role, enabled) {
      must(await sb.from("app_access").upsert({ organisation_id: orgId, app_key: appKey, role_key: role, enabled, updated_at: new Date().toISOString() }));
    },

    async audit(orgId, limit = 100, record) {
      let qy = sb.from("audit_events").select("id, action, actor_user_id, record_type, record_id, created_at, hash").eq("organisation_id", orgId);
      if (record) qy = qy.eq("record_type", record.type).eq("record_id", record.id);
      const rows = must(await qy.order("id", { ascending: false }).limit(limit)) as any[];
      return rows.map((a) => ({ id: String(a.id), action: a.action, actor: a.actor_user_id ?? "System", recordType: a.record_type, recordId: a.record_id, createdAt: a.created_at, hash: a.hash }));
    },
  
    async listRecords(orgId, entity, o = {}) {
      const e = ent(entity);
      let qy = sb.from(e.key).select("*").eq("organisation_id", orgId).eq("archived", o.archived ?? false);
      if (o.siteId && e.siteScoped) qy = qy.eq("site_id", o.siteId);
      if (o.status && e.statuses) qy = qy.eq("status", o.status);
      if (o.where) qy = qy.eq(fieldKey(e, o.where.field), o.where.id);
      if (o.q) qy = qy.ilike(e.title === "reference" ? "reference" : e.title, `%${o.q.replace(/[%_]/g, "")}%`);
      const rows = must(await qy.order("created_at", { ascending: false }).limit(o.limit ?? 500)) as any[];
      return rows.map((r) => toRecord(e, r));
    },
    async getRecord(orgId, entity, id) {
      const e = ent(entity);
      const r = must(await sb.from(e.key).select("*").eq("organisation_id", orgId).eq("id", id).maybeSingle());
      return r ? toRecord(e, r) : null;
    },
    async createRecord(orgId, entity, { siteId, data, status }) {
      const e = ent(entity);
      const row: Record<string, unknown> = { organisation_id: orgId, ...data };
      if (e.siteScoped) row.site_id = siteId;
      if (status && e.statuses) row.status = status;
      return toRecord(e, must(await sb.from(e.key).insert(row).select("*").single()));
    },
    async updateRecord(orgId, entity, id, data) {
      const e = ent(entity);
      must(await sb.from(e.key).update(data).eq("organisation_id", orgId).eq("id", id).select("id").single());
    },
    async setRecordStatus(orgId, entity, id, status) {
      must(await sb.from(ent(entity).key).update({ status }).eq("organisation_id", orgId).eq("id", id).select("id").single());
    },
    async setArchived(orgId, entity, id, archived) {
      must(await sb.from(ent(entity).key).update({ archived }).eq("organisation_id", orgId).eq("id", id).select("id").single());
    },
    async openTimeEntry(orgId) {
      const rows = must(await sb.from("time_entries").select("*").eq("organisation_id", orgId).eq("status", "open").eq("created_by", me).order("clock_in", { ascending: false }).limit(1)) as any[];
      return rows[0] ? toRecord(ent("time_entries"), rows[0]) : null;
    },
    async clockIn(_orgId, siteId, shiftId) {
      return must(await sb.rpc("clock_in", { p_site: siteId, p_shift: shiftId ?? null, p_method: "Browser" })) as string;
    },
    async clockOut(_orgId, entryId) {
      must(await sb.rpc("clock_out", { p_entry: entryId }));
    },

    async caseTeam(orgId, caseId) {
      const rows = must(await sb.from("case_assignments").select("memberships(*)").eq("organisation_id", orgId).eq("case_id", caseId)) as any[];
      return rows.map((r) => r.memberships).filter(Boolean).map(toMember);
    },
    async investigators(orgId) {
      return (must(await sb.from("memberships").select("*").eq("organisation_id", orgId).eq("status", "active").contains("roles", ["investigator"]).order("display_name")) as any[]).map(toMember);
    },
    async setCaseAssignment(orgId, caseId, membershipId, assigned) {
      if (assigned) must(await sb.from("case_assignments").upsert({ organisation_id: orgId, case_id: caseId, membership_id: membershipId, assigned_by: me }, { onConflict: "case_id,membership_id", ignoreDuplicates: true }));
      else must(await sb.from("case_assignments").delete().eq("organisation_id", orgId).eq("case_id", caseId).eq("membership_id", membershipId));
    },

    async attachments(orgId, entity, recordId) {
      return (must(await sb.from("attachments").select("*").eq("organisation_id", orgId).eq("entity", entity).eq("record_id", recordId).order("created_at")) as any[]).map(toAtt);
    },
    async addAttachment(orgId, f) {
      if (f.scan.status === "blocked") throw new Error("This file was blocked by the malware check.");
      const me_ = must(await sb.from("memberships").select("display_name").eq("organisation_id", orgId).eq("user_id", me).maybeSingle()) as any;
      const row = must(await sb.from("attachments").insert({
        organisation_id: orgId, entity: f.entity, record_id: f.recordId, file_name: f.fileName, content_type: f.contentType,
        size_bytes: f.bytes.byteLength, sha256: f.sha256, storage_path: "set-by-database", uploaded_by_name: me_?.display_name ?? null,
      }).select("*").single()) as any;
      const up = await sb.storage.from("attachments").upload(row.storage_path, f.bytes, { contentType: f.contentType, upsert: false });
      if (up.error) throw new Error("The file could not be stored. Try again.");
      // Only the server may mark a file clean. Without the service key it stays pending (not downloadable).
      const admin = adminClient();
      if (admin && f.scan.status === "clean") {
        const { error } = await admin.from("attachments").update({ scan_status: "clean", scanner: f.scan.scanner }).eq("id", row.id);
        if (!error) { row.scan_status = "clean"; row.scanner = f.scan.scanner; }
      }
      return toAtt(row);
    },
    async openAttachment(orgId, id) {
      const a = must(await sb.from("attachments").select("*").eq("organisation_id", orgId).eq("id", id).eq("scan_status", "clean").maybeSingle()) as any;
      if (!a) return null;
      must(await sb.rpc("log_attachment_download", { p_id: id }));
      const signed = await sb.storage.from("attachments").createSignedUrl(a.storage_path, 60, { download: a.file_name });
      if (signed.error) return null;
      return { attachment: toAtt(a), url: signed.data.signedUrl };
    },

    async invitations(orgId) {
      return (must(await sb.from("invitations").select("*").eq("organisation_id", orgId).order("created_at", { ascending: false }).limit(200)) as any[]).map(toInv);
    },
    async createInvitation(orgId, i) {
      const me_ = must(await sb.from("memberships").select("display_name").eq("organisation_id", orgId).eq("user_id", me).maybeSingle()) as any;
      return toInv(must(await sb.from("invitations").insert({
        organisation_id: orgId, email: i.email, roles: i.roles, site_ids: i.siteIds, client_id: i.clientId ?? null, employee_id: i.employeeId ?? null,
        clerk_invitation_id: i.clerkInvitationId ?? null, invited_by_name: me_?.display_name ?? null,
      }).select("*").single()));
    },
    async revokeInvitation(orgId, id) {
      must(await sb.from("invitations").update({ status: "revoked" }).eq("organisation_id", orgId).eq("id", id).eq("status", "pending").select("id").single());
    },

    async portal(orgId): Promise<PortalData> {
      const p = must(await sb.rpc("client_portal", { org: orgId })) as any;
      return {
        client: p.client, sites: p.sites,
        incidents: (p.incidents as any[]).map((x) => ({ id: x.id, reference: x.reference, siteId: x.site_id, category: x.category, severity: x.severity, occurredAt: x.occurred_at, status: x.status, summary: x.summary })),
        enquiries: (p.enquiries as any[]).map((x) => ({ id: x.id, reference: x.reference, subject: x.subject, body: x.body, answer: x.answer, status: x.status, createdAt: x.created_at })),
        stats: { hours30d: Number(p.stats.hours_30d ?? 0), patrols30d: Number(p.stats.patrols_30d ?? 0), incidents30d: Number(p.stats.incidents_30d ?? 0) },
      };
    },
    async raiseEnquiry(orgId, subject, body) {
      return must(await sb.rpc("client_raise_enquiry", { org: orgId, p_subject: subject, p_body: body })) as string;
    },

    async changeCursor(orgId) { return String(must(await sb.rpc("change_cursor", { org: orgId })) ?? 0); },
    async runWelfareEscalation() { return 0; }, // pg_cron runs app_private.run_welfare_escalation() every minute
  };
}

function ent(key: string): EntityDef {
  const e = entityByKey(key);
  if (!e) throw new Error("Not found");
  return e;
}
const fieldKey = (e: EntityDef, k: string) => {
  if (k === "site_id" || e.fields.some((f) => f.key === k)) return k;
  throw new Error("Not found");
};
function toRecord(e: EntityDef, r: any): RecordRow {
  const data: RecordRow["data"] = {};
  for (const f of e.fields) data[f.key] = r[f.key] ?? null;
  return {
    id: r.id, entity: e.key, siteId: e.key === "sites" ? r.id : (r.site_id ?? null), reference: r.reference ?? null, status: r.status ?? null,
    archived: !!r.archived, createdBy: r.created_by ?? "system", createdByName: null, createdAt: r.created_at, updatedAt: r.updated_at ?? r.created_at, data,
  };
}
