import "server-only";
import { normalise, type BrandConfig } from "@occur/branding";
import { entityByKey, type EntityDef, type RoleKey } from "@occur/permissions";
import { privileged, withUser } from "../db";
import { emailConfigured } from "../email";
import type { AppAccess, Attachment, Category, Entry, Invitation, Member, Organisation, PortalData, RecordRow, Repository } from "./types";

/**
 * Postgres implementation. Every call runs inside a transaction as the Postgres role `authenticated`
 * with the signed-in person's id set in request.jwt.claims, so the row level security policies and
 * RPC checks in the migrations apply exactly as they were designed. The privileged connection is
 * used only to record a malware scan result.
 */
const MEMBER = `select m.*,
  coalesce((select array_agg(sa.site_id) from public.site_assignments sa where sa.membership_id = m.id and sa.organisation_id = m.organisation_id), '{}'::uuid[]) as site_ids,
  coalesce((select array_agg(ca.case_id) from public.case_assignments ca where ca.membership_id = m.id and ca.organisation_id = m.organisation_id), '{}'::uuid[]) as case_ids
  from public.memberships m`;
const ATT = "a.id, a.entity, a.record_id, a.file_name, a.content_type, a.size_bytes, a.sha256, a.scan_status, a.scanner, a.uploaded_by_name, a.created_at";
const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error("Not found");
  return `"${s}"`;
};

export function pgRepo(me: string): Repository {
  const run = <T,>(fn: Parameters<typeof withUser<T>>[1]) => withUser(me, fn);

  const toEntry = (e: any): Entry => ({
    id: e.id, bookId: e.book_id, siteId: e.site_id, entryNo: e.entry_no, category: e.category, body: e.body,
    occurredAt: e.occurred_at, recordedAt: e.recorded_at, authorUserId: e.author_user_id, authorName: e.author_name,
    contentHash: e.content_hash, chainHash: e.chain_hash, amendments: Number(e.amendments_n ?? 0), reviewed: Number(e.reviews_n ?? 0) > 0,
  });
  const toMember = (m: any): Member => ({
    id: m.id, organisationId: m.organisation_id, userId: m.user_id, name: m.display_name, email: m.email,
    roles: m.roles, status: m.status, siteIds: m.site_ids ?? [], clientId: m.client_id ?? null, caseIds: m.case_ids ?? [],
  });
  const toAtt = (a: any): Attachment => ({
    id: a.id, entity: a.entity, recordId: a.record_id, fileName: a.file_name, contentType: a.content_type, sizeBytes: Number(a.size_bytes),
    sha256: a.sha256, scanStatus: a.scan_status, scanner: a.scanner, uploadedByName: a.uploaded_by_name, createdAt: a.created_at,
  });
  const toInv = (i: any): Invitation => ({
    id: i.id, email: i.email, roles: i.roles, siteIds: i.site_ids ?? [], clientId: i.client_id, employeeId: i.employee_id, status: i.status,
    invitedByName: i.invited_by_name, createdAt: i.created_at, acceptedAt: i.accepted_at,
    link: i.status === "pending" && !emailConfigured ? `/invite/${i.token}` : null,
  });
  const ENTRY = `select e.*,
    (select count(*) from public.occurrence_entry_amendments a where a.entry_id = e.id) as amendments_n,
    (select count(*) from public.occurrence_entry_reviews r where r.entry_id = e.id) as reviews_n
    from public.occurrence_entries e`;
  const must = <T,>(v: T | undefined | null): T => { if (v == null) throw new Error("Not found"); return v; };

  return {
    async orgsForUser(userId) {
      return run((q) => q(`select o.id, o.slug, o.name from public.memberships m join public.organisations o on o.id = m.organisation_id
        where m.user_id = $1 and m.status = 'active' order by o.name`, [userId]));
    },
    async orgBySlug(slug) {
      return run(async (q) => ((await q(`select id, slug, name from public.organisations where slug = $1`, [slug]))[0] as Organisation | undefined) ?? null);
    },
    async membership(orgId, userId) {
      return run(async (q) => {
        const m = (await q(`select * from (${MEMBER}) m where m.organisation_id = $1 and m.user_id = $2`, [orgId, userId]))[0];
        if (!m) return null;
        const mem = toMember(m);
        if (mem.clientId) mem.siteIds = (await q(`select id from public.sites where organisation_id = $1 and client_id = $2`, [orgId, mem.clientId])).map((x) => x.id);
        return mem;
      });
    },
    async members(orgId) {
      return (await run((q) => q(`select * from (${MEMBER}) m where m.organisation_id = $1 order by m.display_name`, [orgId]))).map(toMember);
    },
    async sites(orgId) {
      return run((q) => q(`select id, name, code from public.sites where organisation_id = $1 order by name`, [orgId]));
    },

    async books(orgId) {
      const rows = await run((q) => q(`select b.id, b.site_id, b.name, b.next_entry_no, s.name as site_name from public.occurrence_books b
        left join public.sites s on s.id = b.site_id where b.organisation_id = $1 order by b.name`, [orgId]));
      return rows.map((b) => ({ id: b.id, siteId: b.site_id, siteName: b.site_name ?? "", name: b.name, nextEntryNo: b.next_entry_no }));
    },
    async entries(orgId, bookId) {
      return (await run((q) => q(`${ENTRY} where e.organisation_id = $1 and e.book_id = $2 order by e.entry_no desc limit 200`, [orgId, bookId]))).map(toEntry);
    },
    async entry(orgId, entryId) {
      return run(async (q) => {
        const e = (await q(`${ENTRY} where e.organisation_id = $1 and e.id = $2`, [orgId, entryId]))[0];
        if (!e) return null;
        const am = await q(`select id, reason, body, author_name, created_at from public.occurrence_entry_amendments where entry_id = $1 order by created_at`, [entryId]);
        const rv = await q(`select id, reviewer_name, comment, created_at from public.occurrence_entry_reviews where entry_id = $1 order by created_at`, [entryId]);
        return {
          entry: toEntry(e),
          amendments: am.map((a) => ({ id: a.id, reason: a.reason, body: a.body, authorName: a.author_name, createdAt: a.created_at })),
          reviews: rv.map((r) => ({ id: r.id, reviewerName: r.reviewer_name, comment: r.comment, createdAt: r.created_at })),
        };
      });
    },
    async submitEntry(_orgId, { bookId, category, body, occurredAt }) {
      const rows = await run((q) => q(`select * from public.submit_occurrence_entry($1, $2, $3, $4)`, [bookId, category satisfies Category, body, occurredAt]));
      return toEntry(must(rows[0]));
    },
    async amendEntry(_orgId, entryId, { reason, body }) {
      await run((q) => q(`select * from public.amend_occurrence_entry($1, $2, $3)`, [entryId, reason, body]));
    },
    async reviewEntry(_orgId, entryId, comment) {
      await run((q) => q(`select * from public.review_occurrence_entry($1, $2)`, [entryId, comment ?? null]));
    },
    async verifyChain(_orgId, bookId) {
      return Boolean((await run((q) => q(`select public.verify_occurrence_chain($1) as ok`, [bookId])))[0]?.ok);
    },

    async branding(orgId) {
      return normalise((await run((q) => q(`select public.current_branding($1) as b`, [orgId])))[0]?.b);
    },
    async brandingAdmin(orgId) {
      return run(async (q) => {
        const b = (await q(`select * from public.org_branding where organisation_id = $1`, [orgId]))[0];
        const h = await q(`select version, published_at, published_by from public.org_branding_history where organisation_id = $1 order by version desc limit 20`, [orgId]);
        return {
          published: normalise(b?.published), draft: b?.draft ? normalise(b.draft) : null, version: b?.version ?? 0, publishedAt: b?.published_at,
          history: h.map((x) => ({ version: x.version, publishedAt: x.published_at, publishedBy: x.published_by })),
        };
      });
    },
    async saveBrandingDraft(orgId, cfg: BrandConfig) { await run((q) => q(`select public.save_branding_draft($1, $2::jsonb)`, [orgId, JSON.stringify(normalise(cfg))])); },
    async discardBrandingDraft(orgId) { await run((q) => q(`select public.save_branding_draft($1, null)`, [orgId])); },
    async publishBranding(orgId) { return Number((await run((q) => q(`select public.publish_branding($1) as v`, [orgId])))[0]?.v); },
    async restoreBranding(orgId, version) { await run((q) => q(`select public.restore_branding($1, $2)`, [orgId, version])); },

    async appAccess(orgId) {
      const rows = await run((q) => q(`select app_key, role_key, enabled from public.app_access where organisation_id = $1`, [orgId]));
      const out: AppAccess = {};
      for (const r of rows) (out[r.app_key] ??= {})[r.role_key as RoleKey] = r.enabled;
      return out;
    },
    async setAppAccess(orgId, appKey, role, enabled) {
      await run((q) => q(`insert into public.app_access (organisation_id, app_key, role_key, enabled, updated_at) values ($1, $2, $3, $4, now())
        on conflict (organisation_id, app_key, role_key) do update set enabled = excluded.enabled, updated_at = now()`, [orgId, appKey, role, enabled]));
    },

    async audit(orgId, limit = 100, record) {
      const rows = await run((q) => q(`select id, action, actor_user_id, record_type, record_id, created_at, hash from public.audit_events
        where organisation_id = $1 ${record ? "and record_type = $3 and record_id = $4" : ""} order by id desc limit $2`,
        record ? [orgId, limit, record.type, record.id] : [orgId, limit]));
      return rows.map((a) => ({ id: String(a.id), action: a.action, actor: a.actor_user_id ?? "System", recordType: a.record_type, recordId: a.record_id, createdAt: a.created_at, hash: a.hash }));
    },

    async listRecords(orgId, entity, o = {}) {
      const e = ent(entity);
      const where = ["organisation_id = $1", "archived = $2"], args: unknown[] = [orgId, o.archived ?? false];
      const add = (cond: string, v: unknown) => { args.push(v); where.push(cond.replace("?", `$${args.length}`)); };
      if (o.siteId && e.siteScoped) add("site_id = ?", o.siteId);
      if (o.status && e.statuses) add("status = ?", o.status);
      if (o.where) add(`${ident(fieldKey(e, o.where.field))} = ?`, o.where.id);
      if (o.q) add(`${ident(e.title === "reference" ? "reference" : e.title)}::text ilike ?`, `%${o.q.replace(/[\\%_]/g, "")}%`);
      args.push(o.limit ?? 500);
      const rows = await run((q) => q(`select * from public.${ident(e.key)} where ${where.join(" and ")} order by created_at desc limit $${args.length}`, args));
      return rows.map((r) => toRecord(e, r));
    },
    async getRecord(orgId, entity, id) {
      const e = ent(entity);
      const r = (await run((q) => q(`select * from public.${ident(e.key)} where organisation_id = $1 and id = $2`, [orgId, id])))[0];
      return r ? toRecord(e, r) : null;
    },
    async createRecord(orgId, entity, { siteId, data, status }) {
      const e = ent(entity);
      const row: Record<string, unknown> = { organisation_id: orgId, ...onlyFields(e, data) };
      if (e.siteScoped) row.site_id = siteId;
      if (status && e.statuses) row.status = status;
      const cols = Object.keys(row);
      const r = (await run((q) => q(`insert into public.${ident(e.key)} (${cols.map(ident).join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning *`, cols.map((c) => row[c]))))[0];
      return toRecord(e, must(r));
    },
    async updateRecord(orgId, entity, id, data) {
      const e = ent(entity);
      const d = onlyFields(e, data), cols = Object.keys(d);
      if (!cols.length) return;
      const r = await run((q) => q(`update public.${ident(e.key)} set ${cols.map((c, i) => `${ident(c)} = $${i + 3}`).join(", ")} where organisation_id = $1 and id = $2 returning id`, [orgId, id, ...cols.map((c) => d[c])]));
      must(r[0]);
    },
    async setRecordStatus(orgId, entity, id, status) {
      must((await run((q) => q(`update public.${ident(ent(entity).key)} set status = $3 where organisation_id = $1 and id = $2 returning id`, [orgId, id, status])))[0]);
    },
    async setArchived(orgId, entity, id, archived) {
      must((await run((q) => q(`update public.${ident(ent(entity).key)} set archived = $3 where organisation_id = $1 and id = $2 returning id`, [orgId, id, archived])))[0]);
    },
    async openTimeEntry(orgId) {
      const r = (await run((q) => q(`select * from public.time_entries where organisation_id = $1 and status = 'open' and created_by = $2 order by clock_in desc limit 1`, [orgId, me])))[0];
      return r ? toRecord(ent("time_entries"), r) : null;
    },
    async clockIn(_orgId, siteId, shiftId) {
      return (await run((q) => q(`select public.clock_in($1, $2, 'Browser') as id`, [siteId, shiftId ?? null])))[0]!.id as string;
    },
    async clockOut(_orgId, entryId) {
      await run((q) => q(`select public.clock_out($1)`, [entryId]));
    },

    async caseTeam(orgId, caseId) {
      return (await run((q) => q(`select * from (${MEMBER}) m where m.organisation_id = $1
        and m.id in (select membership_id from public.case_assignments where organisation_id = $1 and case_id = $2) order by m.display_name`, [orgId, caseId]))).map(toMember);
    },
    async investigators(orgId) {
      return (await run((q) => q(`select * from (${MEMBER}) m where m.organisation_id = $1 and m.status = 'active' and m.roles @> array['investigator'] order by m.display_name`, [orgId]))).map(toMember);
    },
    async setCaseAssignment(orgId, caseId, membershipId, assigned) {
      await run((q) => assigned
        ? q(`insert into public.case_assignments (organisation_id, case_id, membership_id, assigned_by) values ($1, $2, $3, $4) on conflict (case_id, membership_id) do nothing`, [orgId, caseId, membershipId, me])
        : q(`delete from public.case_assignments where organisation_id = $1 and case_id = $2 and membership_id = $3`, [orgId, caseId, membershipId]));
    },

    async attachments(orgId, entity, recordId) {
      return (await run((q) => q(`select ${ATT} from public.attachments a where a.organisation_id = $1 and a.entity = $2 and a.record_id = $3 order by a.created_at`, [orgId, entity, recordId]))).map(toAtt);
    },
    async addAttachment(orgId, f) {
      if (f.scan.status === "blocked") throw new Error("This file was blocked by the malware check.");
      const row = await run(async (q) => {
        const name = (await q(`select display_name from public.memberships where organisation_id = $1 and user_id = $2`, [orgId, me]))[0]?.display_name ?? null;
        return must((await q(`insert into public.attachments (organisation_id, entity, record_id, file_name, content_type, size_bytes, sha256, storage_path, content, uploaded_by_name)
          values ($1, $2, $3, $4, $5, $6, $7, 'set-by-database', $8, $9) returning id, entity, record_id, file_name, content_type, size_bytes, sha256, scan_status, scanner, uploaded_by_name, created_at`,
          [orgId, f.entity, f.recordId, f.fileName, f.contentType, f.bytes.byteLength, f.sha256, Buffer.from(f.bytes), name]))[0]);
      });
      // Only the server may mark a file clean; the person who uploaded it cannot.
      if (f.scan.status === "clean") {
        await privileged((q) => q(`update public.attachments set scan_status = 'clean', scanner = $2 where id = $1`, [row.id, f.scan.scanner]));
        row.scan_status = "clean"; row.scanner = f.scan.scanner;
      }
      return toAtt(row);
    },
    async openAttachment(orgId, id) {
      return run(async (q) => {
        const a = (await q(`select ${ATT}, a.content from public.attachments a where a.organisation_id = $1 and a.id = $2 and a.scan_status = 'clean'`, [orgId, id]))[0];
        if (!a) return null;
        await q(`select public.log_attachment_download($1)`, [id]);
        return { attachment: toAtt(a), bytes: new Uint8Array(a.content as Buffer) };
      });
    },

    async invitations(orgId) {
      return (await run((q) => q(`select * from public.invitations where organisation_id = $1 order by created_at desc limit 200`, [orgId]))).map(toInv);
    },
    async createInvitation(orgId, i) {
      return toInv(must((await run((q) => q(`insert into public.invitations (organisation_id, email, roles, site_ids, client_id, employee_id, invited_by_name)
        values ($1, $2, $3, $4, $5, $6, (select display_name from public.memberships where organisation_id = $1 and user_id = $7)) returning *`,
        [orgId, i.email, i.roles, i.siteIds, i.clientId ?? null, i.employeeId ?? null, me])))[0]));
    },
    async revokeInvitation(orgId, id) {
      must((await run((q) => q(`update public.invitations set status = 'revoked' where organisation_id = $1 and id = $2 and status = 'pending' returning id`, [orgId, id])))[0]);
    },

    async portal(orgId): Promise<PortalData> {
      const p = must((await run((q) => q(`select public.client_portal($1) as p`, [orgId])))[0]?.p) as any;
      return {
        client: p.client, sites: p.sites,
        incidents: (p.incidents as any[]).map((x) => ({ id: x.id, reference: x.reference, siteId: x.site_id, category: x.category, severity: x.severity, occurredAt: x.occurred_at, status: x.status, summary: x.summary })),
        enquiries: (p.enquiries as any[]).map((x) => ({ id: x.id, reference: x.reference, subject: x.subject, body: x.body, answer: x.answer, status: x.status, createdAt: x.created_at })),
        stats: { hours30d: Number(p.stats.hours_30d ?? 0), patrols30d: Number(p.stats.patrols_30d ?? 0), incidents30d: Number(p.stats.incidents_30d ?? 0) },
      };
    },
    async raiseEnquiry(orgId, subject, body) {
      return (await run((q) => q(`select public.client_raise_enquiry($1, $2, $3) as ref`, [orgId, subject, body])))[0]!.ref as string;
    },

    async changeCursor(orgId) { return String((await run((q) => q(`select public.change_cursor($1) as c`, [orgId])))[0]?.c ?? 0); },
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
/** Only columns the entity defines can be written; anything else is dropped. */
function onlyFields(e: EntityDef, data: Record<string, unknown>) {
  const ok = new Set(e.fields.map((f) => f.key));
  return Object.fromEntries(Object.entries(data).filter(([k]) => ok.has(k)));
}
function toRecord(e: EntityDef, r: any): RecordRow {
  const data: RecordRow["data"] = {};
  for (const f of e.fields) data[f.key] = r[f.key] ?? null;
  return {
    id: r.id, entity: e.key, siteId: e.key === "sites" ? r.id : (r.site_id ?? null), reference: r.reference ?? null, status: r.status ?? null,
    archived: !!r.archived, createdBy: r.created_by ?? "system", createdByName: null, createdAt: r.created_at, updatedAt: r.updated_at ?? r.created_at, data,
  };
}
