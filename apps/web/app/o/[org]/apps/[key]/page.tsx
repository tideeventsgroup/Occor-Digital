import { base, moduleContext } from "@/lib/records";
import { Analytics } from "@/components/modules/analytics";
import { Chat } from "@/components/modules/chat";
import { ClockPanel } from "@/components/modules/clock";
import { LiveBoard } from "@/components/modules/board";
import { RotaGrid } from "@/components/modules/rota-grid";

export default async function ModuleHome({ params, searchParams }: { params: Promise<{ org: string; key: string }>; searchParams: Promise<{ channel?: string; clock?: string; week?: string; site?: string; published?: string }> }) {
  const { org, key } = await params;
  const sp = await searchParams;
  const { v, r, m, entities } = await moduleContext(org, key);
  if (key === "connect") return <Chat org={org} channelId={sp.channel} />;
  if (key === "analytics") return <Analytics org={org} />;

  const counts = await Promise.all(entities.map(async (e) => ({ e, rows: await r.listRecords(v.org.id, e.key) })));
  return (
    <>
      {key === "attendance" && <ClockPanel org={org} done={sp.clock} />}
      {key === "operations" && <LiveBoard org={org} />}
      {key === "scheduling" && <RotaGrid org={org} week={sp.week} site={sp.site} published={sp.published} />}
      {counts.map(({ e, rows }) => (
        <section key={e.key} aria-label={e.plural} style={{ marginBottom: 6 }}>
          <h2 style={{ fontSize: 16, margin: "0 0 8px" }}>{e.plural}</h2>
          <div className="stats">
            <a className="stat" href={`${base(org, key)}/${e.key}`}><b>{rows.length}</b><span>All {e.plural.toLowerCase()}</span></a>
            {e.statuses?.map((s) => {
              const n = rows.filter((x) => x.status === s.key).length;
              return n > 0 ? <a key={s.key} className="stat" href={`${base(org, key)}/${e.key}?status=${s.key}`}><b>{n}</b><span>{s.label}</span></a> : null;
            })}
          </div>
        </section>
      ))}
      {entities.length === 0 && key !== "operations" && <p className="notice warn">Your role cannot see any records in {m.name}. Ask an administrator if you need access.</p>}
      <section className="card" aria-labelledby="f-h">
        <h2 id="f-h">In {m.name}</h2>
        <ul style={{ margin: 0, paddingLeft: 18, lineHeight: "26px" }}>{m.features.map((f) => <li key={f}>{f}</li>)}</ul>
      </section>
    </>
  );
}
