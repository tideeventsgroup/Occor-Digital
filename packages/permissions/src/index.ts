/**
 * OCCUR permission catalogue — the single source of truth.
 * Implemented twice in lockstep: here (UI + server checks) and in SQL
 * (`app_private.has_permission`, seeded by `pnpm gen:sql`). See docs/PERMISSIONS.md.
 * Code checks permissions, never role names.
 */

import { ROLES, type Grant, type RoleKey, type Scope } from "./roles.ts";
import { ENTITIES, permKey } from "./entities.ts";
export * from "./roles.ts";
export * from "./entities.ts";

const ALL_ADMIN: Grant = { owner: "org", company_admin: "org" };
const MGMT: Grant = { ...ALL_ADMIN, operations_manager: "org" };

const STATIC = {
  "org.settings.manage": { label: "Manage organisation settings", grant: ALL_ADMIN },
  "org.billing.manage": { label: "Manage billing", grant: { owner: "org" } },
  "org.branding.manage": { label: "Manage branding and white-label", grant: ALL_ADMIN },
  "org.apps.manage": { label: "Set who can open each application", grant: ALL_ADMIN },
  "users.manage": { label: "Invite and manage users", grant: ALL_ADMIN },
  "roles.manage": { label: "Manage roles", grant: ALL_ADMIN },
  "audit.read": { label: "Read the audit log", grant: ALL_ADMIN },

  "sites.read": { label: "See sites", grant: { ...MGMT, supervisor: "site", investigator: "case", officer: "site", client_admin: "client", client_user: "client" } },
  "sites.manage": { label: "Create and edit sites", grant: MGMT },

  "occurrence.read": { label: "Read the occurrence book", grant: { ...MGMT, supervisor: "site", investigator: "case", officer: "site" } },
  "occurrence.entry.create": { label: "Write occurrence entries", grant: { ...MGMT, supervisor: "site", officer: "site" } },
  "occurrence.entry.amend": { label: "Amend occurrence entries", grant: { ...MGMT, supervisor: "site", officer: "own" } },
  "occurrence.entry.review": { label: "Review occurrence entries", grant: { ...MGMT, supervisor: "site" } },
  "occurrence.book.manage": { label: "Manage occurrence books", grant: { ...MGMT, supervisor: "site" } },

  "client.portal.read": { label: "Use the client portal", grant: { client_admin: "client", client_user: "client" } },
  "client.portal.enquire": { label: "Raise enquiries from the client portal", grant: { client_admin: "client", client_user: "client" } },
  "cases.assign": { label: "Choose who investigates a case", grant: MGMT },
  "reports.run": { label: "Run reports and analytics", grant: { ...MGMT, supervisor: "site", investigator: "case" } },
  "attendance.clock": { label: "Clock in and out", grant: { ...MGMT, supervisor: "site", officer: "site" } },
} satisfies Record<string, { label: string; grant: Grant }>;

const ACTION_LABEL = { read: "See", create: "Add", manage: "Edit and change the status of" } as const;

/** Static permissions plus <entity>.read / .create / .manage for every record type in ENTITIES. */
export const CATALOGUE: Record<string, { label: string; grant: Grant }> = { ...STATIC };
for (const e of ENTITIES) {
  for (const action of ["read", "create", "manage"] as const) {
    const key = permKey(e, action);
    if (CATALOGUE[key]) continue; // overrides such as sites.read keep their hand-written grant
    CATALOGUE[key] = { label: `${ACTION_LABEL[action]} ${e.plural.toLowerCase()}`, grant: e[action] };
  }
}

export type PermissionKey = string;
export const PERMISSIONS = Object.keys(CATALOGUE);

export interface Actor {
  userId: string;
  roles: readonly RoleKey[];
  /** Site ids the actor is currently assigned to (for client users: their client's sites). */
  siteIds: readonly string[];
  /** Investigation cases the actor is assigned to ("case" scope). */
  caseIds?: readonly string[];
  status?: "active" | "suspended" | "deactivated";
}

export interface Target {
  siteId?: string | null;
  authorId?: string | null;
  /** Cases the record belongs to. A case-scoped grant needs one of them to be assigned to the actor. */
  caseIds?: readonly string[] | null;
}

/** The widest scope any of the actor's roles grants for a permission, or null. */
export function scopeFor(actor: Actor, key: PermissionKey): Scope | null {
  const grant: Grant | undefined = CATALOGUE[key]?.grant;
  if (!grant) return null;
  const order: Scope[] = ["org", "client", "site", "case", "own"];
  let best: Scope | null = null;
  for (const r of actor.roles) {
    const s = grant[r];
    if (s && (best === null || order.indexOf(s) < order.indexOf(best))) best = s;
  }
  return best;
}

/** Fail-closed permission check. Mirrors app_private.has_permission in SQL. */
export function can(actor: Actor | null | undefined, key: PermissionKey, target: Target = {}): boolean {
  if (!actor || (actor.status && actor.status !== "active")) return false;
  const grant: Grant | undefined = CATALOGUE[key]?.grant;
  if (!grant) return false; // unknown permission: fail closed
  return actor.roles.some((r) => {
    const s = grant[r];
    if (!s) return false;
    if (s === "org") return true;
    if (s === "site" || s === "client") return target.siteId == null ? true : actor.siteIds.includes(target.siteId);
    if (s === "own") return target.authorId == null ? true : target.authorId === actor.userId;
    // "case": only records linked to a case assigned to the actor. With no record (a menu or page gate) it is allowed;
    // a record target that carries no case link is refused, so case scope never widens to a site or author.
    if (target.caseIds != null) return target.caseIds.some((c) => actor.caseIds?.includes(c) ?? false);
    return target.siteId == null && target.authorId == null;
  });
}

export class Forbidden extends Error {
  permission: PermissionKey;
  constructor(permission: PermissionKey) {
    super(`Not allowed: ${permission}`);
    this.permission = permission;
    this.name = "Forbidden";
  }
}

export function requirePermission(actor: Actor | null | undefined, key: PermissionKey, target?: Target): asserts actor is Actor {
  if (!can(actor, key, target)) throw new Forbidden(key);
}

/** Map a Clerk organisation role ("org:supervisor") to OCCUR role keys. */
export function rolesFromClerk(orgRole: string | null | undefined, extra: readonly string[] = []): RoleKey[] {
  const raw = [orgRole ?? "", ...extra].map((r) => r.replace(/^org:/, ""));
  const mapped = raw.map((r) => (r === "admin" ? "company_admin" : r === "member" ? "officer" : r));
  return [...new Set(mapped.filter((r): r is RoleKey => (ROLES as readonly string[]).includes(r)))];
}
export * from "./validate.ts";
