import { can } from "@occur/permissions";
import { entityContext, lookupsFor, show } from "@/lib/records";

/** CSV of the records the viewer can see, with the same filters as the list. Formula-looking cells are neutralised. */
export async function GET(req: Request, { params }: { params: Promise<{ org: string; key: string; entity: string }> }) {
  const { org, key, entity } = await params;
  const { v, r, e } = await entityContext(org, key, entity);
  const sp = new URL(req.url).searchParams;
  const rows = await r.listRecords(v.org.id, e.key, { q: sp.get("q") ?? undefined, status: sp.get("status") || undefined, siteId: sp.get("site") || undefined, archived: sp.get("archived") === "1", limit: 5000 });
  const lookups = await lookupsFor(v.org.id, e, (p) => can(v.actor, p));
  const cell = (x: unknown) => {
    let s = x == null ? "" : String(x);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = [...(e.refPrefix ? ["Reference"] : []), ...(e.siteScoped ? ["Site"] : []), ...e.fields.map((f) => f.label), ...(e.statuses ? ["Status"] : []), "Added"];
  const lines = rows.map((row) => [
    ...(e.refPrefix ? [row.reference] : []),
    ...(e.siteScoped ? [lookups.sites?.get(row.siteId ?? "") ?? ""] : []),
    ...e.fields.map((f) => (f.type === "ref" || f.type === "boolean" ? show(f, row.data[f.key], lookups) : row.data[f.key])),
    ...(e.statuses ? [e.statuses.find((s) => s.key === row.status)?.label ?? row.status] : []),
    row.createdAt,
  ].map(cell).join(","));
  const body = "﻿" + [head.map(cell).join(","), ...lines].join("\r\n");
  return new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${e.key}-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" } });
}
