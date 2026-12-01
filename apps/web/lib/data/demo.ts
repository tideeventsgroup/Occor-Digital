import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { normalise, OCCUR_DEFAULT, type BrandConfig } from "@occur/branding";
import { can, canMove, entityByKey, permKey, scopeFor, type EntityDef, type PermissionKey, type RecordData, type RoleKey, type Target } from "@occur/permissions";
import { welfareMoves } from "@occur/ops";
import { recordTarget } from "../target";
import { nextRef, seedRecords, type DemoRecord, type RecordStore } from "./demo-records";
import type {
  Amendment, AppAccess, Attachment, AuditEvent, Book, Category, Entry, Invitation, Member, Organisation, PortalData, RecordRow, Repository, Review,
} from "./types";

/**
 * Demo mode: an in-memory copy of the Supabase schema with the same rules as the SQL
 * (permission scopes, immutable entries, gapless numbering, hash chain, audit).
 * Used until Clerk and Supabase keys are configured. Data resets when the server restarts.
 */

interface Store extends RecordStore {
  orgs: Organisation[];
  members: Member[];
  books: (Book & { orgId: string; lastChain: string | null })[];
  entries: (Omit<Entry, "amendments" | "reviewed"> & { orgId: string })[];
  amendments: (Amendment & { orgId: string; entryId: string; authorUserId: string })[];
  reviews: (Review & { orgId: string; entryId: string })[];
  branding: Record<string, { published: BrandConfig; draft: BrandConfig | null; version: number; publishedAt: string | null; history: { version: number; publishedAt: string; publishedBy: string | null; config: BrandConfig }[] }>;
  access: Record<string, AppAccess>;
  audit: (AuditEvent & { orgId: string })[];
  caseAssignments: { orgId: string; caseId: string; membershipId: string }[];
  attachments: (Attachment & { orgId: string; bytes: Uint8Array; uploadedBy: string })[];
  invitations: (Invitation & { orgId: string; token: string })[];
  /** Bumped on every write; live screens refresh when it moves. */
  version: number;
}

export const DEMO_PEOPLE = [
  { userId: "user_morag", name: "Morag Fraser", role: "Company admin", org: "northgate" },
  { userId: "user_callum", name: "Callum Reid", role: "Supervisor, Merchant Square", org: "northgate" },
  { userId: "user_aisha", name: "Aisha Khan", role: "Security officer, Merchant Square", org: "northgate" },
  { userId: "user_ines", name: "Ines Murray", role: "Investigator, one case assigned", org: "northgate" },
  { userId: "user_lorna", name: "Lorna Bain", role: "Client, Merchant Square Management", org: "northgate" },
  { userId: "user_dana", name: "Dana Price", role: "Company admin", org: "raven" },
] as const;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

function seed(): Store {
  const N = "org_northgate", R = "org_raven";
  const s: Store = {
    orgs: [
      { id: N, slug: "northgate", name: "Northgate Security" },
      { id: R, slug: "raven", name: "Raven Security" },
    ],
    members: [
      { id: "m1", organisationId: N, userId: "user_morag", name: "Morag Fraser", email: "morag@northgate.example", roles: ["company_admin"], status: "active", siteIds: [], caseIds: [] },
      { id: "m2", organisationId: N, userId: "user_callum", name: "Callum Reid", email: "callum@northgate.example", roles: ["supervisor"], status: "active", siteIds: ["site_msq"], caseIds: [] },
      { id: "m3", organisationId: N, userId: "user_aisha", name: "Aisha Khan", email: "aisha@northgate.example", roles: ["officer"], status: "active", siteIds: ["site_msq"], caseIds: [] },
      { id: "m4", organisationId: N, userId: "user_ross", name: "Ross Gallagher", email: "ross@northgate.example", roles: ["officer"], status: "active", siteIds: ["site_hpo"], caseIds: [] },
      { id: "m6", organisationId: N, userId: "user_ines", name: "Ines Murray", email: "ines@northgate.example", roles: ["investigator"], status: "active", siteIds: [], caseIds: [] },
      { id: "m7", organisationId: N, userId: "user_lorna", name: "Lorna Bain", email: "lorna@merchantsquare.example", roles: ["client_user"], status: "active", siteIds: [], clientId: "cli_msq", caseIds: [] },
      { id: "m5", organisationId: R, userId: "user_dana", name: "Dana Price", email: "dana@raven.example", roles: ["company_admin"], status: "active", siteIds: [], caseIds: [] },
    ],
    books: [
      { id: "book_msq", orgId: N, siteId: "site_msq", siteName: "Merchant Square Retail", name: "Main entrance book", nextEntryNo: 1, lastChain: null },
      { id: "book_hpo", orgId: N, siteId: "site_hpo", siteName: "Harbour Point Offices", name: "Main reception book", nextEntryNo: 1, lastChain: null },
      { id: "book_rhq", orgId: R, siteId: "site_rhq", siteName: "Raven HQ", name: "Gatehouse book", nextEntryNo: 1, lastChain: null },
    ],
    entries: [], amendments: [], reviews: [], audit: [],
    branding: {
      [N]: { published: normalise({ displayName: "Northgate Security" }), draft: null, version: 1, publishedAt: null, history: [] },
      [R]: {
        published: normalise({ displayName: "Raven Security", colours: { primary: "#2B0B3F", secondary: "#8E2FB5", accent: "#C77DFF", bg: "#FAF7FC", bgDark: "#130F18" }, app: { tiles: "brand" }, login: { poweredByOccur: true } }),
        draft: null, version: 1, publishedAt: null, history: [],
      },
    },
    access: { [N]: {}, [R]: {} },
    caseAssignments: [{ orgId: N, caseId: "case_thefts", membershipId: "m6" }],
    attachments: [], invitations: [], version: 1,
    ...seedRecords(N, R),
  };
  const day = (h: number, m: number) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const add = (book: string, uid: string, cat: Category, body: string, at: string) => {
    const b = s.books.find((x) => x.id === book)!;
    const m = s.members.find((x) => x.userId === uid)!;
    const ch = sha([b.id, b.nextEntryNo, cat, body, at, uid].join("|"));
    const chain = sha((b.lastChain ?? "") + ch);
    s.entries.push({ id: randomUUID(), orgId: b.orgId, bookId: b.id, siteId: b.siteId, entryNo: b.nextEntryNo, category: cat, body, occurredAt: at, recordedAt: at, authorUserId: uid, authorName: m.name, contentHash: ch, chainHash: chain });
    b.nextEntryNo++; b.lastChain = chain;
  };
  add("book_msq", "user_aisha", "handover", "Took over from night shift. Radio 4 handed over, keys for bin store signed out to cleaners.", day(6, 2));
  add("book_msq", "user_aisha", "patrol", "Full external patrol completed. All fire exits secure, east gate chain intact.", day(9, 12));
  add("book_msq", "user_aisha", "visitor", "Fire alarm engineer from Clyde Fire signed in, escorted to panel room.", day(10, 40));
  add("book_msq", "user_callum", "fire_safety", "Fire exit 3 on the east corridor blocked by stock cages. Store manager told, cages moved.", day(13, 36));
  add("book_hpo", "user_ross", "patrol", "Car park level 2 patrol complete. One vehicle with lights on, reception informed.", day(8, 30));
  return s;
}

const g = globalThis as unknown as { __occurDemo?: Store };
const db = () => (g.__occurDemo ??= seed());
export const resetDemo = () => { g.__occurDemo = seed(); };
/** Live updates in demo mode: the store version moves on every write. */
export const demoVersion = () => db().version;

/** Demo stand-in for Clerk's invitation email: opening the link joins the organisation as the invited person. */
export function acceptDemoInvitation(token: string): { userId: string; orgSlug: string } | null {
  const s = db();
  const inv = s.invitations.find((i) => i.token === token && i.status === "pending");
  if (!inv) return null;
  const userId = `user_${inv.email.split("@")[0]!.replace(/[^a-z0-9]/gi, "").toLowerCase()}_${inv.id.slice(0, 4)}`;
  const emp = inv.employeeId ? (s.records.employees ?? []).find((x) => x.id === inv.employeeId && x.orgId === inv.orgId) : undefined;
  const name = emp ? String(emp.data.full_name) : inv.email.split("@")[0]!;
  s.members.push({ id: randomUUID(), organisationId: inv.orgId, userId, name, email: inv.email, roles: inv.roles, status: "active", siteIds: inv.siteIds, clientId: inv.clientId ?? null, caseIds: [] });
  if (emp) emp.data.user_id = userId;
  inv.status = "accepted"; inv.acceptedAt = new Date().toISOString();
  const prev = s.audit.filter((a) => a.orgId === inv.orgId).at(-1)?.hash ?? "";
  s.audit.push({ id: randomUUID(), orgId: inv.orgId, action: "invitations.accepted", actor: name, recordType: "invitations", recordId: inv.id, createdAt: inv.acceptedAt, hash: sha(prev + inv.id) });
  s.version++;
  return { userId, orgSlug: s.orgs.find((o) => o.id === inv.orgId)!.slug };
}

/** Demo personas plus anyone who joined through an invitation. */
export const demoUserExists = (userId: string) => db().members.some((m) => m.userId === userId && m.status === "active");

/**
 * Clerk mode without Supabase: make the signed-in user's active Clerk company exist in the
 * in-memory store so its pages open (empty) instead of 404ing. Idempotent. Resets on restart.
 */
export function provisionDemoOrg(o: { id: string; slug: string; name: string; userId: string; userName: string; email?: string | null; roles: RoleKey[] }) {
  const s = db();
  let org = s.orgs.find((x) => x.id === o.id || x.slug === o.slug);
  if (!org) {
    org = { id: o.id, slug: o.slug, name: o.name };
    s.orgs.push(org);
    s.branding[o.id] = { published: normalise({ displayName: o.name }), draft: null, version: 1, publishedAt: null, history: [] };
    s.access[o.id] = {};
  }
  if (!s.members.some((m) => m.organisationId === org!.id && m.userId === o.userId)) {
    s.members.push({
      id: randomUUID(), organisationId: org.id, userId: o.userId, name: o.userName, email: o.email ?? null,
      roles: o.roles.length ? o.roles : ["officer"], status: "active", siteIds: [],
    });
  }
}

class NotFound extends Error { constructor() { super("Not found"); this.name = "NotFound"; } }

export function demoRepo(userId: string | null): Repository {
  /** Client users reach their client's sites; investigators their assigned cases. */
  const derive = (m: Member): Member => ({
    ...m,
    siteIds: m.clientId ? (db().records.sites ?? []).filter((x) => x.orgId === m.organisationId && x.data.client_id === m.clientId).map((x) => x.id) : m.siteIds,
    caseIds: db().caseAssignments.filter((a) => a.orgId === m.organisationId && a.membershipId === m.id).map((a) => a.caseId),
  });
  const me = (orgId: string) => { const m = db().members.find((x) => x.organisationId === orgId && x.userId === userId && x.status === "active"); return m ? derive(m) : null; };
  const actorFor = (orgId: string) => { const m = me(orgId); return m ? { userId: m.userId, roles: m.roles, siteIds: m.siteIds, caseIds: m.caseIds, status: m.status } : null; };
  const allow = (orgId: string, p: PermissionKey, t: Target = {}) => {
    if (!can(actorFor(orgId), p, t)) throw new NotFound();
  };
  const audit = (orgId: string, action: string, recordType?: string, recordId?: string) => {
    db().version++;
    const prev = db().audit.filter((a) => a.orgId === orgId).at(-1)?.hash ?? "";
    const createdAt = new Date().toISOString();
    db().audit.push({ id: randomUUID(), orgId, action, actor: me(orgId)?.name ?? "System", recordType, recordId, createdAt, hash: sha(prev + action + (recordId ?? "") + createdAt) });
  };
  const toEntry = (e: Store["entries"][number]): Entry => ({
    ...e,
    amendments: db().amendments.filter((a) => a.entryId === e.id).length,
    reviewed: db().reviews.some((r) => r.entryId === e.id),
  });
  const brand = (orgId: string) => (db().branding[orgId] ??= { published: OCCUR_DEFAULT, draft: null, version: 0, publishedAt: null, history: [] });

  return {
    async orgsForUser(uid) {
      const ids = db().members.filter((m) => m.userId === uid && m.status === "active").map((m) => m.organisationId);
      return db().orgs.filter((o) => ids.includes(o.id));
    },
    async orgBySlug(slug) { return db().orgs.find((o) => o.slug === slug) ?? null; },
    async membership(orgId, uid) { const m = db().members.find((x) => x.organisationId === orgId && x.userId === uid); return m ? derive(m) : null; },
    async members(orgId) { allow(orgId, "users.manage"); return db().members.filter((m) => m.organisationId === orgId).map(derive); },
    async sites(orgId) {
      const a = actorFor(orgId);
      return (db().records.sites ?? []).filter((x) => x.orgId === orgId && !x.archived && can(a, "sites.read", { siteId: x.id }))
        .map((x) => ({ id: x.id, name: String(x.data.name), code: (x.data.code as string) ?? null }))
        .sort((x, y) => x.name.localeCompare(y.name));
    },

    async books(orgId) {
      const a = actorFor(orgId);
      return db().books.filter((b) => b.orgId === orgId && can(a, "occurrence.read", { siteId: b.siteId }));
    },
    async entries(orgId, bookId) {
      const b = db().books.find((x) => x.id === bookId && x.orgId === orgId);
      if (!b) throw new NotFound();
      allow(orgId, "occurrence.read", { siteId: b.siteId });
      return db().entries.filter((e) => e.bookId === bookId).sort((x, y) => y.entryNo - x.entryNo).map(toEntry);
    },
    async entry(orgId, entryId) {
      const e = db().entries.find((x) => x.id === entryId && x.orgId === orgId);
      if (!e || !can(actorFor(orgId), "occurrence.read", { siteId: e.siteId })) return null;
      return {
        entry: toEntry(e),
        amendments: db().amendments.filter((a) => a.entryId === e.id),
        reviews: db().reviews.filter((r) => r.entryId === e.id),
      };
    },
    async submitEntry(orgId, { bookId, category, body, occurredAt }) {
      const b = db().books.find((x) => x.id === bookId && x.orgId === orgId);
      if (!b) throw new NotFound();
      allow(orgId, "occurrence.entry.create", { siteId: b.siteId });
      if (new Date(occurredAt).getTime() > Date.now() + 5 * 60_000) throw new Error("The time it happened cannot be in the future.");
      const ch = sha([b.id, b.nextEntryNo, category, body, occurredAt, userId].join("|"));
      const chain = sha((b.lastChain ?? "") + ch);
      const row = { id: randomUUID(), orgId, bookId, siteId: b.siteId, entryNo: b.nextEntryNo, category, body, occurredAt, recordedAt: new Date().toISOString(), authorUserId: userId!, authorName: me(orgId)!.name, contentHash: ch, chainHash: chain };
      db().entries.push(row); b.nextEntryNo++; b.lastChain = chain;
      audit(orgId, "occurrence.entry.submitted", "occurrence_entry", row.id);
      return toEntry(row);
    },
    async amendEntry(orgId, entryId, { reason, body }) {
      const e = db().entries.find((x) => x.id === entryId && x.orgId === orgId);
      if (!e) throw new NotFound();
      allow(orgId, "occurrence.entry.amend", { siteId: e.siteId, authorId: e.authorUserId });
      db().amendments.push({ id: randomUUID(), orgId, entryId, reason, body, authorUserId: userId!, authorName: me(orgId)!.name, createdAt: new Date().toISOString() });
      audit(orgId, "occurrence.entry.amended", "occurrence_entry", entryId);
    },
    async reviewEntry(orgId, entryId, comment) {
      const e = db().entries.find((x) => x.id === entryId && x.orgId === orgId);
      if (!e) throw new NotFound();
      allow(orgId, "occurrence.entry.review", { siteId: e.siteId });
      db().reviews.push({ id: randomUUID(), orgId, entryId, reviewerName: me(orgId)!.name, comment: comment?.trim() || null, createdAt: new Date().toISOString() });
      audit(orgId, "occurrence.entry.reviewed", "occurrence_entry", entryId);
    },
    async verifyChain(orgId, bookId) {
      const b = db().books.find((x) => x.id === bookId && x.orgId === orgId);
      if (!b) throw new NotFound();
      allow(orgId, "occurrence.read", { siteId: b.siteId });
      let prev = "";
      for (const e of db().entries.filter((x) => x.bookId === bookId).sort((x, y) => x.entryNo - y.entryNo)) {
        if (e.chainHash !== sha(prev + e.contentHash)) return false;
        prev = e.chainHash;
      }
      return true;
    },

    async branding(orgId) { return me(orgId) ? brand(orgId).published : OCCUR_DEFAULT; },
    async brandingAdmin(orgId) {
      allow(orgId, "org.branding.manage");
      const b = brand(orgId);
      return { published: b.published, draft: b.draft, version: b.version, publishedAt: b.publishedAt, history: b.history.map(({ config: _c, ...h }) => h).reverse() };
    },
    async saveBrandingDraft(orgId, cfg) { allow(orgId, "org.branding.manage"); brand(orgId).draft = normalise(cfg); audit(orgId, "branding.draft_saved", "branding"); },
    async discardBrandingDraft(orgId) { allow(orgId, "org.branding.manage"); brand(orgId).draft = null; audit(orgId, "branding.draft_discarded", "branding"); },
    async publishBranding(orgId) {
      allow(orgId, "org.branding.manage");
      const b = brand(orgId);
      if (!b.draft) throw new Error("There is no draft to publish.");
      b.published = b.draft; b.draft = null; b.version++; b.publishedAt = new Date().toISOString();
      b.history.push({ version: b.version, publishedAt: b.publishedAt, publishedBy: me(orgId)?.name ?? null, config: b.published });
      audit(orgId, "branding.published", "branding", String(b.version));
      return b.version;
    },
    async restoreBranding(orgId, version) {
      allow(orgId, "org.branding.manage");
      const h = brand(orgId).history.find((x) => x.version === version);
      if (!h) throw new NotFound();
      brand(orgId).draft = h.config;
      audit(orgId, "branding.restored_to_draft", "branding", String(version));
    },

    async appAccess(orgId) { if (!me(orgId)) throw new NotFound(); return db().access[orgId] ?? {}; },
    async setAppAccess(orgId, appKey, role: RoleKey, enabled) {
      allow(orgId, "org.apps.manage");
      const a = (db().access[orgId] ??= {});
      (a[appKey] ??= {})[role] = enabled;
      audit(orgId, `app_access.${enabled ? "granted" : "removed"}`, "app", `${appKey}:${role}`);
    },

    async audit(orgId, limit = 100, record) {
      allow(orgId, "audit.read");
      return db().audit.filter((a) => a.orgId === orgId && (!record || (a.recordType === record.type && a.recordId === record.id))).slice(-limit).reverse();
    },

    async listRecords(orgId, entity, o = {}) {
      const e = ent(entity);
      const a = actorFor(orgId);
      const q = o.q?.trim().toLowerCase();
      return rows(e).filter((r) => r.orgId === orgId && r.archived === (o.archived ?? false) && can(a, permKey(e, "read"), target(e, r))
        && (!o.siteId || r.siteId === o.siteId) && (!o.status || r.status === o.status)
        && (!o.where || (o.where.field === "site_id" ? r.siteId : r.data[o.where.field]) === o.where.id)
        && (!q || String(e.title === "reference" ? r.reference : r.data[e.title] ?? "").toLowerCase().includes(q)))
        .sort((x, y) => y.createdAt.localeCompare(x.createdAt)).slice(0, o.limit ?? 500).map(out);
    },
    async getRecord(orgId, entity, id) {
      const e = ent(entity);
      const r = rows(e).find((x) => x.id === id && x.orgId === orgId);
      return r && can(actorFor(orgId), permKey(e, "read"), target(e, r)) ? out(r) : null;
    },
    async createRecord(orgId, entity, { siteId, data, status }) {
      const e = ent(entity);
      if (e.siteScoped && !rows(ent("sites")).some((x) => x.id === siteId && x.orgId === orgId)) throw new Error("Choose a site.");
      allow(orgId, permKey(e, "create"), target(e, { id: "new", siteId: e.siteScoped ? siteId : null, createdBy: userId ?? "", data }));
      checkRefs(e, orgId, data);
      const now = new Date().toISOString();
      const full: RecordData = {};
      for (const f of e.fields) full[f.key] = data[f.key] ?? (f.type === "boolean" ? false : null);
      const row: DemoRecord = {
        id: randomUUID(), entity: e.key, orgId, siteId: e.siteScoped ? siteId! : null,
        reference: e.refPrefix ? nextRef(db(), orgId, e.refPrefix) : null,
        status: e.statuses ? (status && e.statuses.some((s) => s.key === status) ? status : e.statuses[0]!.key) : null,
        archived: false, createdBy: userId!, createdAt: now, updatedAt: now, data: full,
      };
      if (e.key === "sites") row.siteId = row.id;
      (db().records[e.key] ??= []).push(row);
      audit(orgId, `${e.key}.created`, e.key, row.id);
      return out(row);
    },
    async updateRecord(orgId, entity, id, data) {
      const e = ent(entity);
      const r = mine(e, orgId, id, "manage");
      checkRefs(e, orgId, data);
      for (const f of e.fields) if (f.key in data) r.data[f.key] = data[f.key] ?? null;
      r.updatedAt = new Date().toISOString();
      audit(orgId, `${e.key}.updated`, e.key, id);
    },
    async setRecordStatus(orgId, entity, id, status) {
      const e = ent(entity);
      const r = mine(e, orgId, id, "manage");
      if (!canMove(e, r.status, status)) throw new Error("That status change is not allowed.");
      r.status = status; r.updatedAt = new Date().toISOString();
      audit(orgId, `${e.key}.status`, e.key, id);
    },
    async setArchived(orgId, entity, id, archived) {
      const e = ent(entity);
      const r = mine(e, orgId, id, "manage");
      r.archived = archived; r.updatedAt = new Date().toISOString();
      audit(orgId, `${e.key}.${archived ? "archived" : "updated"}`, e.key, id);
    },

    async openTimeEntry(orgId) {
      const r = (db().records.time_entries ?? []).find((x) => x.orgId === orgId && x.createdBy === userId && x.status === "open");
      return r ? out(r) : null;
    },
    async clockIn(orgId, siteId, shiftId) {
      if (!rows(ent("sites")).some((x) => x.id === siteId && x.orgId === orgId)) throw new NotFound();
      allow(orgId, "attendance.clock", { siteId });
      if ((db().records.time_entries ?? []).some((x) => x.orgId === orgId && x.createdBy === userId && x.status === "open")) throw new Error("You are already clocked in.");
      const emp = (db().records.employees ?? []).find((x) => x.orgId === orgId && x.data.user_id === userId);
      const now = new Date().toISOString();
      const row: DemoRecord = {
        id: randomUUID(), entity: "time_entries", orgId, siteId, reference: null, status: "open", archived: false, createdBy: userId!, createdAt: now, updatedAt: now,
        data: { employee_id: emp?.id ?? null, shift_id: shiftId ?? null, clock_in: now, clock_out: null, method: "Browser", exception: null },
      };
      (db().records.time_entries ??= []).push(row);
      audit(orgId, "time_entries.created", "time_entries", row.id);
      return row.id;
    },
    async clockOut(orgId, entryId) {
      const r = (db().records.time_entries ?? []).find((x) => x.id === entryId && x.orgId === orgId && x.createdBy === userId && x.status === "open");
      if (!r || !can(actorFor(orgId), "attendance.clock", { siteId: r.siteId ?? undefined })) throw new NotFound();
      r.data.clock_out = new Date().toISOString(); r.status = "submitted"; r.updatedAt = r.data.clock_out;
      audit(orgId, "time_entries.status", "time_entries", r.id);
    },

    async caseTeam(orgId, caseId) {
      const e = ent("cases");
      const c = rows(e).find((x) => x.id === caseId && x.orgId === orgId);
      if (!c || !can(actorFor(orgId), permKey(e, "read"), target(e, c))) throw new NotFound();
      const ids = db().caseAssignments.filter((a) => a.orgId === orgId && a.caseId === caseId).map((a) => a.membershipId);
      return db().members.filter((m) => ids.includes(m.id)).map(derive);
    },
    async investigators(orgId) {
      allow(orgId, "cases.assign");
      return db().members.filter((m) => m.organisationId === orgId && m.status === "active" && m.roles.includes("investigator")).map(derive);
    },
    async setCaseAssignment(orgId, caseId, membershipId, assigned) {
      allow(orgId, "cases.assign");
      if (!rows(ent("cases")).some((x) => x.id === caseId && x.orgId === orgId) || !db().members.some((m) => m.id === membershipId && m.organisationId === orgId)) throw new NotFound();
      const list = db().caseAssignments;
      const i = list.findIndex((a) => a.orgId === orgId && a.caseId === caseId && a.membershipId === membershipId);
      if (assigned && i < 0) list.push({ orgId, caseId, membershipId });
      if (!assigned && i >= 0) list.splice(i, 1);
      audit(orgId, `cases.${assigned ? "assigned" : "unassigned"}`, "cases", caseId);
    },

    async attachments(orgId, entity, recordId) {
      const e = ent(entity);
      const r = rows(e).find((x) => x.id === recordId && x.orgId === orgId);
      if (!e.files || !r || !can(actorFor(orgId), permKey(e, "read"), target(e, r))) return [];
      return db().attachments.filter((a) => a.orgId === orgId && a.entity === entity && a.recordId === recordId).map(pubAtt);
    },
    async addAttachment(orgId, f) {
      const e = ent(f.entity);
      const r = rows(e).find((x) => x.id === f.recordId && x.orgId === orgId);
      const a = actorFor(orgId);
      if (!e.files || !r || !can(a, permKey(e, "read"), target(e, r)) || !a || (!scopeFor(a, permKey(e, "create")) && !scopeFor(a, permKey(e, "manage")))) throw new NotFound();
      const row = {
        id: randomUUID(), orgId, entity: f.entity, recordId: f.recordId, fileName: f.fileName, contentType: f.contentType, sizeBytes: f.bytes.byteLength,
        sha256: f.sha256, scanStatus: f.scan.status, scanner: f.scan.scanner, uploadedBy: userId!, uploadedByName: me(orgId)?.name ?? null,
        createdAt: new Date().toISOString(), bytes: f.bytes,
      } satisfies Store["attachments"][number];
      db().attachments.push(row);
      audit(orgId, "attachments.uploaded", f.entity, f.recordId);
      return pubAtt(row);
    },
    async openAttachment(orgId, id) {
      const at = db().attachments.find((x) => x.id === id && x.orgId === orgId);
      if (!at || at.scanStatus !== "clean") return null;
      const e = ent(at.entity);
      const r = rows(e).find((x) => x.id === at.recordId && x.orgId === orgId);
      if (!r || !can(actorFor(orgId), permKey(e, "read"), target(e, r))) return null;
      audit(orgId, "attachments.downloaded", at.entity, at.recordId);
      return { attachment: pubAtt(at), bytes: at.bytes };
    },

    async invitations(orgId) {
      allow(orgId, "users.manage");
      return db().invitations.filter((i) => i.orgId === orgId).map(({ orgId: _o, token, ...i }) => ({ ...i, demoLink: i.status === "pending" ? `/invite/${token}` : null }))
        .sort((x, y) => y.createdAt.localeCompare(x.createdAt));
    },
    async createInvitation(orgId, input) {
      allow(orgId, "users.manage");
      const email = input.email.trim().toLowerCase();
      if (db().invitations.some((i) => i.orgId === orgId && i.status === "pending" && i.email === email)) throw new Error("There is already a pending invitation for that email.");
      if (input.roles.includes("owner") && !me(orgId)?.roles.includes("owner")) throw new Error("Only an owner can invite another owner.");
      if (input.employeeId && !(db().records.employees ?? []).some((x) => x.id === input.employeeId && x.orgId === orgId)) throw new NotFound();
      const row = { id: randomUUID(), orgId, token: randomBytes(18).toString("base64url"), email, roles: input.roles, siteIds: input.siteIds, clientId: input.clientId ?? null,
        employeeId: input.employeeId ?? null, status: "pending" as const, invitedByName: me(orgId)?.name ?? null, createdAt: new Date().toISOString(), acceptedAt: null };
      db().invitations.push(row);
      audit(orgId, "invitations.sent", "invitations", row.id);
      const { orgId: _o, token, ...pub } = row;
      return { ...pub, demoLink: `/invite/${token}` };
    },
    async revokeInvitation(orgId, id) {
      allow(orgId, "users.manage");
      const i = db().invitations.find((x) => x.id === id && x.orgId === orgId && x.status === "pending");
      if (!i) throw new NotFound();
      i.status = "revoked";
      audit(orgId, "invitations.revoked", "invitations", id);
    },

    async portal(orgId): Promise<PortalData> {
      const m = me(orgId);
      if (!m?.clientId) throw new NotFound();
      allow(orgId, "client.portal.read");
      const client = (db().records.clients ?? []).find((x) => x.id === m.clientId && x.orgId === orgId);
      if (!client) throw new NotFound();
      const sites = (db().records.sites ?? []).filter((x) => x.orgId === orgId && !x.archived && x.data.client_id === m.clientId);
      const ids = new Set(sites.map((x) => x.id));
      const since = (days: number) => new Date(Date.now() - days * 864e5).toISOString();
      const incidents = (db().records.incidents ?? []).filter((x) => x.orgId === orgId && !x.archived && ids.has(x.siteId ?? "") && String(x.data.occurred_at) > since(90));
      const hours = (db().records.time_entries ?? []).filter((x) => x.orgId === orgId && ids.has(x.siteId ?? "") && x.status === "approved" && String(x.data.clock_in) > since(30) && x.data.clock_out)
        .reduce((h, x) => h + (new Date(String(x.data.clock_out)).getTime() - new Date(String(x.data.clock_in)).getTime()) / 36e5 - Number(x.data.break_minutes ?? 0) / 60, 0);
      return {
        client: { id: client.id, name: String(client.data.name) },
        sites: sites.map((x) => ({ id: x.id, name: String(x.data.name), address: (x.data.address as string) ?? null })).sort((a, b) => a.name.localeCompare(b.name)),
        incidents: incidents.sort((a, b) => String(b.data.occurred_at).localeCompare(String(a.data.occurred_at))).map((x) => ({
          id: x.id, reference: x.reference ?? null, siteId: x.siteId!, category: String(x.data.category), severity: String(x.data.severity),
          occurredAt: String(x.data.occurred_at), status: x.status ?? "open", summary: (x.data.client_summary as string) ?? null,
        })),
        enquiries: (db().records.enquiries ?? []).filter((x) => x.orgId === orgId && !x.archived && x.data.client_id === m.clientId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((x) => ({ id: x.id, reference: x.reference ?? null, subject: String(x.data.subject), body: String(x.data.body), answer: (x.data.answer as string) ?? null, status: x.status ?? "open", createdAt: x.createdAt })),
        stats: {
          hours30d: Math.round(hours * 100) / 100,
          patrols30d: (db().records.patrol_tours ?? []).filter((x) => x.orgId === orgId && ids.has(x.siteId ?? "") && x.status === "completed" && String(x.data.started_at) > since(30)).length,
          incidents30d: incidents.filter((x) => String(x.data.occurred_at) > since(30)).length,
        },
      };
    },
    async raiseEnquiry(orgId, subject, body) {
      const m = me(orgId);
      if (!m?.clientId) throw new NotFound();
      allow(orgId, "client.portal.enquire");
      if (!subject.trim() || !body.trim()) throw new Error("Add a subject and the details.");
      const now = new Date().toISOString();
      const row: DemoRecord = {
        id: randomUUID(), entity: "enquiries", orgId, siteId: null, reference: nextRef(db(), orgId, "ENQ"), status: "open", archived: false, createdBy: userId!, createdAt: now, updatedAt: now,
        data: { client_id: m.clientId, subject: subject.trim().slice(0, 500), body: body.trim().slice(0, 20000), answer: null },
      };
      (db().records.enquiries ??= []).push(row);
      audit(orgId, "enquiries.created", "enquiries", row.id);
      return row.reference!;
    },

    async changeCursor(orgId) { return me(orgId) ? String(db().version) : "0"; },
    async runWelfareEscalation(orgId) {
      const list = (db().records.welfare_checks ?? []).filter((x) => x.orgId === orgId && !x.archived);
      const moves = welfareMoves(list.map((x) => ({ id: x.id, status: x.status, dueAt: String(x.data.due_at), answeredAt: (x.data.answered_at as string) ?? null })));
      for (const mv of moves) {
        const r = list.find((x) => x.id === mv.id)!;
        r.status = mv.to; r.updatedAt = new Date().toISOString();
        const prev = db().audit.filter((a) => a.orgId === orgId).at(-1)?.hash ?? "";
        db().audit.push({ id: randomUUID(), orgId, action: "welfare_checks.status", actor: "System", recordType: "welfare_checks", recordId: r.id, createdAt: r.updatedAt, hash: sha(prev + r.id + mv.to) });
        db().version++;
      }
      return moves.length;
    },
  };

  function ent(key: string): EntityDef { const e = entityByKey(key); if (!e) throw new NotFound(); return e; }
  function rows(e: EntityDef) { return db().records[e.key] ?? []; }
  function target(e: EntityDef, r: { id: string; siteId?: string | null; createdBy: string; data: RecordData }) { return recordTarget(e, r, casesFrom); }
  function casesFrom(entity: string, field: string, id: string) { return (db().records[entity] ?? []).filter((x) => x.data[field] === id).map((x) => x.id); }
  function mine(e: EntityDef, orgId: string, id: string, action: "manage") {
    const r = rows(e).find((x) => x.id === id && x.orgId === orgId);
    if (!r) throw new NotFound();
    allow(orgId, permKey(e, action), target(e, r));
    return r;
  }
  function checkRefs(e: EntityDef, orgId: string, data: RecordData) {
    for (const f of e.fields) {
      if (f.type !== "ref" || data[f.key] == null) continue;
      if (!(db().records[f.ref!] ?? []).some((x) => x.id === data[f.key] && x.orgId === orgId)) throw new Error(`Choose ${f.label.toLowerCase()} from the list.`);
    }
  }
  function pubAtt({ orgId: _o, bytes: _b, uploadedBy: _u, ...a }: Store["attachments"][number]): Attachment { return a; }
  function out({ orgId: _o, ...r }: DemoRecord): RecordRow {
    return { ...r, data: { ...r.data }, createdByName: db().members.find((m) => m.organisationId === _o && m.userId === r.createdBy)?.name ?? null };
  }
}
