import { can, permKey } from "@occur/permissions";
import { dateTime } from "@/lib/format";
import { base, entityContext, lookupsFor, show, statusPill, titleOf } from "@/lib/records";

export default async function EntityList({ params, searchParams }: {
  params: Promise<{ org: string; key: string; entity: string }>;
  searchParams: Promise<{ q?: string; status?: string; site?: string; archived?: string }>;
}) {
  const { org, key, entity } = await params;
  const sp = await searchParams;
  const { v, r, e } = await entityContext(org, key, entity);
  const showArchived = sp.archived === "1";
  const rows = await r.listRecords(v.org.id, e.key, { q: sp.q, status: sp.status || undefined, siteId: sp.site || undefined, archived: showArchived });
  const lookups = await lookupsFor(v.org.id, e, (p) => can(v.actor, p));
  const sites = e.siteScoped ? await r.sites(v.org.id) : [];
  const canCreate = e.siteScoped ? sites.some((s) => can(v.actor, permKey(e, "create"), { siteId: s.id })) : can(v.actor, permKey(e, "create"));
  const cols = e.fields.filter((f) => f.list && f.key !== e.title);
  const b = `${base(org, key)}/${e.key}`;
  const qs = new URLSearchParams(Object.entries(sp).filter(([, x]) => x) as [string, string][]).toString();

  return (
    <section className="card" aria-labelledby="list-h">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12, flexWrap: "wrap", gap: 10 }}>
        <h2 id="list-h" style={{ margin: 0 }}>{showArchived ? `Archived ${e.plural.toLowerCase()}` : e.plural} <span className="pill">{rows.length}</span></h2>
        <div className="row" style={{ gap: 8 }}>
          <a className="btn" href={`${b}/export${qs ? `?${qs}` : ""}`} download>Export CSV</a>
          {canCreate && <a className="btn p" href={`${b}/new`}>New {e.singular.toLowerCase()}</a>}
        </div>
      </div>
      {sp.archived === "1" && rows.length === 0 && <p className="muted">Nothing archived.</p>}
      <form className="filters" method="get" role="search" aria-label={`Filter ${e.plural.toLowerCase()}`}>
        <label className="field"><span>Search</span><input className="inp" name="q" defaultValue={sp.q} placeholder={`Search ${e.plural.toLowerCase()}`} /></label>
        {e.statuses && (
          <label className="field"><span>Status</span>
            <select className="inp" name="status" defaultValue={sp.status ?? ""}>
              <option value="">Any</option>
              {e.statuses.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </label>
        )}
        {e.siteScoped && sites.length > 1 && (
          <label className="field"><span>Site</span>
            <select className="inp" name="site" defaultValue={sp.site ?? ""}>
              <option value="">All my sites</option>
              {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        )}
        <label className="check"><input type="checkbox" name="archived" value="1" defaultChecked={showArchived} /> <span>Archived</span></label>
        <button className="btn" type="submit">Apply</button>
      </form>
      {rows.length === 0 ? <p className="muted">No {e.plural.toLowerCase()} yet{canCreate ? ". Add the first one with the button above." : "."}</p> : (
        <div className="tw" tabIndex={0} role="region" aria-label={e.plural}>
          <table className="t">
            <thead><tr>
              {e.refPrefix && e.title !== "reference" && <th scope="col">Reference</th>}
              <th scope="col">{e.title === "reference" ? "Reference" : e.fields.find((f) => f.key === e.title)?.label}</th>
              {e.siteScoped && <th scope="col">Site</th>}
              {cols.map((f) => <th key={f.key} scope="col">{f.label}</th>)}
              {e.statuses && <th scope="col">Status</th>}
              <th scope="col">Added</th>
            </tr></thead>
            <tbody>
              {rows.map((row) => {
                const st = statusPill(e, row.status);
                return (
                  <tr key={row.id}>
                    {e.refPrefix && e.title !== "reference" && <td className="mono">{row.reference}</td>}
                    <td><a href={`${b}/${row.id}`}>{titleOf(e, row, lookups)}</a></td>
                    {e.siteScoped && <td>{lookups.sites?.get(row.siteId ?? "") ?? "—"}</td>}
                    {cols.map((f) => <td key={f.key}>{show(f, row.data[f.key], lookups)}</td>)}
                    {e.statuses && <td>{st && <span className={st.cls}>{st.label}</span>}</td>}
                    <td className="muted" style={{ whiteSpace: "nowrap" }}>{dateTime(row.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
