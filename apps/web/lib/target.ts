import type { EntityDef, Target } from "@occur/permissions";

interface RowLike { id: string; siteId?: string | null; createdBy: string; data: Record<string, unknown> }

/**
 * The permission target for a record: its site, author and (for Investigations) the cases it belongs to.
 * `casesFrom` resolves reversed links (cases that point at an incident); without it those records get no case,
 * which only ever narrows what a case-scoped person can do.
 */
export function recordTarget(e: EntityDef, row: RowLike, casesFrom?: (entity: string, field: string, id: string) => string[]): Target {
  const t: Target = { siteId: e.key === "sites" ? row.id : e.siteScoped ? row.siteId ?? undefined : undefined, authorId: row.createdBy };
  const l = e.caseLink;
  if (l) {
    if ("self" in l) t.caseIds = [row.id];
    else if ("field" in l) t.caseIds = row.data[l.field] ? [String(row.data[l.field])] : [];
    else t.caseIds = casesFrom ? casesFrom(l.from.entity, l.from.field, row.id) : [];
  }
  return t;
}
