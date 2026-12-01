import { notFound } from "next/navigation";
import { can, ENTITIES, permKey } from "@occur/permissions";
import { dateTime } from "@/lib/format";
import { recordTarget } from "@/lib/target";
import { base, entityContext, lookupsFor, show, statusPill, titleOf } from "@/lib/records";
import { ActionForm, Submit } from "@/components/forms";
import { RecordFields } from "@/components/record-fields";
import { RecordExtras } from "@/components/record-extras";
import { setArchived, setStatus, updateRecord } from "../../actions";

export default async function RecordPage({ params, searchParams }: { params: Promise<{ org: string; key: string; entity: string; id: string }>; searchParams: Promise<{ saved?: string; moved?: string }> }) {
  const { org, key, entity, id } = await params;
  const sp = await searchParams;
  const { v, r, e } = await entityContext(org, key, entity);
  const row = await r.getRecord(v.org.id, e.key, id);
  if (!row) notFound();
  const actorCan = (p: string) => can(v.actor, p);
  const lookups = await lookupsFor(v.org.id, e, actorCan);
  const tgt = recordTarget(e, row);
  const canManage = can(v.actor, permKey(e, "manage"), tgt);
  const st = statusPill(e, row.status);
  const moves = canManage ? (e.statuses?.find((s) => s.key === row.status)?.to ?? []).map((k) => e.statuses!.find((s) => s.key === k)!) : [];
  const title = titleOf(e, row, lookups);
  const b = base(org, key);

  // Records elsewhere that point at this one (client → contracts, case → evidence, channel → messages …)
  const related = await Promise.all(ENTITIES.flatMap((re) => re.fields.filter((f) => f.type === "ref" && f.ref === e.key).map((f) => ({ re, f })))
    .filter(({ re }) => can(v.actor, permKey(re, "read")))
    .map(async ({ re, f }) => ({ re, f, rows: await r.listRecords(v.org.id, re.key, { where: { field: f.key, id: row.id }, limit: 20 }) })));
  if (e.key === "sites") {
    for (const re of ENTITIES.filter((x) => x.siteScoped && can(v.actor, permKey(x, "read"), { siteId: row.id }))) {
      related.push({ re, f: { key: "site_id", label: "Site", type: "ref", ref: "sites" }, rows: await r.listRecords(v.org.id, re.key, { siteId: row.id, limit: 20 }) });
    }
  }
  const history = can(v.actor, "audit.read") ? await r.audit(v.org.id, 50, { type: e.key, id: row.id }) : [];

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
        <div>
          <p className="faint" style={{ margin: 0 }}><a href={`${b}/${e.key}`}>{e.plural}</a> › {e.singular}</p>
          <h2 style={{ margin: "4px 0 0", fontSize: 22 }}>{title}</h2>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {row.reference && e.title !== "reference" && <span className="pill mono">{row.reference}</span>}
          {st && <span className={st.cls}>{st.label}</span>}
          {row.archived && <span className="pill warn">Archived</span>}
        </div>
      </div>
      <div role="status">
        {sp.saved && <p className="notice ok">Saved{row.reference ? ` as ${row.reference}` : ""}.</p>}
        {sp.moved && <p className="notice ok">Status changed to {e.statuses?.find((s) => s.key === sp.moved)?.label ?? sp.moved}.</p>}
      </div>

      <div className="grid2">
        <div className="stack">
          <section className="card" aria-labelledby="d-h">
            <h2 id="d-h">Details</h2>
            <dl className="kv">
              {e.siteScoped && <><dt>Site</dt><dd>{lookups.sites?.get(row.siteId ?? "") ?? "—"}</dd></>}
              {e.fields.map((f) => (
                <FieldRow key={f.key} label={f.label} value={show(f, row.data[f.key], lookups)} long={f.type === "longtext"} />
              ))}
              <dt>Added</dt><dd>{dateTime(row.createdAt)}{row.createdByName ? ` by ${row.createdByName}` : ""}</dd>
              {row.updatedAt !== row.createdAt && <><dt>Last changed</dt><dd>{dateTime(row.updatedAt)}</dd></>}
            </dl>
          </section>

          <RecordExtras org={org} moduleKey={key} e={e} row={row} v={v} />

          {related.filter((x) => x.rows.length > 0 || can(v.actor, permKey(x.re, "create"))).map(({ re, f, rows }) => (
            <section className="card" key={`${re.key}-${f.key}`} aria-label={re.plural}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <h2 style={{ margin: 0 }}>{re.plural} <span className="pill">{rows.length}</span></h2>
                {can(v.actor, permKey(re, "create"), f.key === "site_id" ? { siteId: row.id } : {}) && (
                  <a className="btn" href={`/o/${org}/apps/${re.module}/${re.key}/new?${f.key}=${row.id}`}>Add</a>
                )}
              </div>
              {rows.length > 0 && (
                <ul style={{ margin: "10px 0 0", paddingLeft: 18, lineHeight: "28px" }}>
                  {rows.map((x) => {
                    const s = statusPill(re, x.status);
                    return <li key={x.id}><a href={`/o/${org}/apps/${re.module}/${re.key}/${x.id}`}>{x.reference ? `${x.reference} · ` : ""}{titleOf(re, x)}</a>{s && <> <span className={s.cls}>{s.label}</span></>}</li>;
                  })}
                </ul>
              )}
            </section>
          ))}
        </div>

        <div className="stack">
          {moves.length > 0 && (
            <section className="card" aria-labelledby="s-h">
              <h2 id="s-h">Change status</h2>
              <p className="muted" style={{ marginTop: 0 }}>Now: {st?.label}. Each change is recorded with your name and the time.</p>
              <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
                {moves.map((m) => (
                  <form key={m.key} action={setStatus.bind(null, org, key, e.key, row.id)}>
                    <input type="hidden" name="status" value={m.key} />
                    <button className={`btn${m.tone === "ok" || m.tone === "brand" ? " p" : m.tone === "danger" ? " danger" : ""}`} type="submit">{m.label}</button>
                  </form>
                ))}
              </div>
            </section>
          )}

          {canManage && (
            <section className="card" aria-labelledby="e-h">
              <h2 id="e-h">Edit</h2>
              <ActionForm action={updateRecord.bind(null, org, key, e.key, row.id)}>
                <RecordFields e={e} values={row.data} lookups={lookups} hide={["author_name"]} />
                <div className="row"><Submit>Save changes</Submit></div>
              </ActionForm>
              <form action={setArchived.bind(null, org, key, e.key, row.id)} style={{ marginTop: 12 }}>
                <input type="hidden" name="archived" value={row.archived ? "0" : "1"} />
                <button className="btn danger" type="submit">{row.archived ? "Restore from archive" : `Archive ${e.singular.toLowerCase()}`}</button>
              </form>
            </section>
          )}

          {history.length > 0 && (
            <section className="card" aria-labelledby="h-h">
              <h2 id="h-h">History</h2>
              <ol style={{ margin: 0, paddingLeft: 18, lineHeight: "26px" }}>
                {history.map((h) => <li key={h.id}>{h.action.split(".").pop()?.replace("created", "Added").replace("updated", "Edited").replace("status", "Status changed").replace("archived", "Archived")} · {h.actor} · <span className="muted">{dateTime(h.createdAt)}</span></li>)}
              </ol>
            </section>
          )}
        </div>
      </div>
    </>
  );
}

function FieldRow({ label, value, long }: { label: string; value: string; long?: boolean }) {
  return <><dt>{label}</dt><dd style={long ? { whiteSpace: "pre-wrap" } : undefined}>{value}</dd></>;
}
