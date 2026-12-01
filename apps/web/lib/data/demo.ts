import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { normalise, OCCUR_DEFAULT, type BrandConfig } from "@occur/branding";
import { can, canMove, entityByKey, permKey, type EntityDef, type PermissionKey, type RecordData, type RoleKey } from "@occur/permissions";
import { nextRef, seedRecords, type DemoRecord, type RecordStore } from "./demo-records";
import type {
  Amendment, AppAccess, AuditEvent, Book, Category, Entry, Member, Organisation, RecordRow, Repository, Review,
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
}

export const DEMO_PEOPLE = [
  { userId: "user_morag", name: "Morag Fraser", role: "Company admin", org: "northgate" },
  { userId: "user_callum", name: "Callum Reid", role: "Supervisor, Merchant Square", org: "northgate" },
  { userId: "user_aisha", name: "Aisha Khan", role: "Security officer, Merchant Square", org: "northgate" },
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
      { id: "m1", organisationId: N, userId: "user_morag", name: "Morag Fraser", email: "morag@northgate.example", roles: ["company_admin"], status: "active", siteIds: [] },
      { id: "m2", organisationId: N, userId: "user_callum", name: "Callum Reid", email: "callum@northgate.example", roles: ["supervisor"], status: "active", siteIds: ["site_msq"] },
      { id: "m3", organisationId: N, userId: "user_aisha", name: "Aisha Khan", email: "aisha@northgate.example", roles: ["officer"], status: "active", siteIds: ["site_msq"] },
      { id: "m4", organisationId: N, userId: "user_ross", name: "Ross Gallagher", email: "ross@northgate.example", roles: ["officer"], status: "active", siteIds: ["site_hpo"] },
      { id: "m5", organisationId: R, userId: "user_dana", name: "Dana Price", email: "dana@raven.example", roles: ["company_admin"], status: "active", siteIds: [] },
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
  const me = (orgId: string) => db().members.find((m) => m.organisationId === orgId && m.userId === userId && m.status === "active") ?? null;
  const actorFor = (orgId: string) => { const m = me(orgId); return m ? { userId: m.userId, roles: m.roles, siteIds: m.siteIds, status: m.status } : null; };
  const allow = (orgId: string, p: PermissionKey, t: { siteId?: string; authorId?: string } = {}) => {
    if (!can(actorFor(orgId), p, t)) throw new NotFound();
  };
  const audit = (orgId: string, action: string, recordType?: string, recordId?: string) => {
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
    async membership(orgId, uid) { return db().members.find((m) => m.organisationId === orgId && m.userId === uid) ?? null; },
    async members(orgId) { allow(orgId, "users.manage"); return db().members.filter((m) => m.organisationId === orgId); },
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
      allow(orgId, permKey(e, "create"), { siteId: e.siteScoped ? siteId ?? undefined : undefined, authorId: userId ?? undefined });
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
  };

  function ent(key: string): EntityDef { const e = entityByKey(key); if (!e) throw new NotFound(); return e; }
  function rows(e: EntityDef) { return db().records[e.key] ?? []; }
  function target(e: EntityDef, r: DemoRecord) { return { siteId: e.key === "sites" ? r.id : e.siteScoped ? r.siteId ?? undefined : undefined, authorId: r.createdBy }; }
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
  function out({ orgId: _o, ...r }: DemoRecord): RecordRow {
    return { ...r, data: { ...r.data }, createdByName: db().members.find((m) => m.organisationId === _o && m.userId === r.createdBy)?.name ?? null };
  }
}
