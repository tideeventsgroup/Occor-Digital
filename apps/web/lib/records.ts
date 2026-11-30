import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { can, entitiesFor, entityByKey, permKey, statusOf, type EntityDef, type FieldDef } from "@occur/permissions";
import { moduleByKey } from "@occur/modules";
import { appsFor } from "./apps";
import type { RecordRow } from "./data/types";
import { dateTime } from "./format";
import { repo, viewerFor } from "./session";

/** Module + viewer, after checking the viewer may open the application. 404 otherwise. */
export const moduleContext = cache(async (org: string, key: string) => {
  const v = await viewerFor(org);
  const r = await repo();
  const m = moduleByKey(key);
  if (!m || !appsFor(v.actor.roles, await r.appAccess(v.org.id)).some((a) => a.key === key)) notFound();
  const entities = entitiesFor(key).filter((e) => can(v.actor, permKey(e, "read")));
  return { v, r, m, entities };
});

/** Entity inside a module the viewer can read, or 404. */
export async function entityContext(org: string, key: string, entity: string) {
  const ctx = await moduleContext(org, key);
  const e = ctx.entities.find((x) => x.key === entity);
  if (!e) notFound();
  return { ...ctx, e };
}

export type Lookups = Record<string, Map<string, string>>;

/** id → title maps for every entity this one references (only records the viewer can see). */
export async function lookupsFor(orgId: string, e: EntityDef, actorCan: (perm: string) => boolean): Promise<Lookups> {
  const r = await repo();
  const targets = new Set(e.fields.filter((f) => f.type === "ref").map((f) => f.ref!));
  if (e.siteScoped) targets.add("sites");
  const out: Lookups = {};
  for (const t of targets) {
    const te = entityByKey(t)!;
    out[t] = new Map();
    if (!actorCan(permKey(te, "read"))) continue;
    for (const row of await r.listRecords(orgId, t, { limit: 1000 })) out[t].set(row.id, titleOf(te, row));
  }
  return out;
}

const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });

export function show(fd: FieldDef | undefined, value: unknown, lookups: Lookups = {}): string {
  if (value == null || value === "") return "—";
  if (!fd) return String(value);
  switch (fd.type) {
    case "boolean": return value ? "Yes" : "No";
    case "money": return money.format(Number(value));
    case "date": return dateFmt.format(new Date(String(value)));
    case "datetime": return dateTime(String(value));
    case "ref": return lookups[fd.ref!]?.get(String(value)) ?? "Not visible to you";
    default: return String(value);
  }
}

export function titleOf(e: EntityDef, row: RecordRow, lookups: Lookups = {}): string {
  if (e.title === "reference") return row.reference ?? "Draft";
  const fd = e.fields.find((f) => f.key === e.title);
  const t = show(fd, row.data[e.title], lookups);
  return t === "—" ? e.singular : t;
}

export function statusPill(e: EntityDef, status: string | null | undefined) {
  const s = statusOf(e, status);
  return s ? { label: s.label, cls: `pill${s.tone && s.tone !== "neutral" ? " " + s.tone : ""}` } : null;
}

export const base = (org: string, key: string) => `/o/${org}/apps/${key}`;
