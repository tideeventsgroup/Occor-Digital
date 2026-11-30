import { can, entityByKey, permKey } from "@occur/permissions";
import { dateTime } from "@/lib/format";
import { repo, viewerFor } from "@/lib/session";
import { ActionForm, Submit } from "@/components/forms";
import { postMessage } from "@/app/o/[org]/apps/[key]/actions";

export async function Chat({ org, channelId }: { org: string; channelId?: string }) {
  const v = await viewerFor(org);
  const r = await repo();
  if (!can(v.actor, permKey(entityByKey("channels")!, "read"))) return <p className="notice warn">Your role cannot open Connect channels yet.</p>;
  const channels = (await r.listRecords(v.org.id, "channels")).sort((a, b) => String(a.data.name).localeCompare(String(b.data.name)));
  const ch = channels.find((c) => c.id === channelId) ?? channels[0];
  const msgs = ch ? (await r.listRecords(v.org.id, "messages", { where: { field: "channel_id", id: ch.id }, limit: 200 })).reverse() : [];
  const canPost = can(v.actor, permKey(entityByKey("messages")!, "create"));
  return (
    <div className="chat">
      <nav className="card" aria-label="Channels" style={{ padding: 8 }}>
        {channels.map((c) => <a key={c.id} href={`/o/${org}/apps/connect?channel=${c.id}`} aria-current={c.id === ch?.id ? "page" : undefined}># {String(c.data.name)}</a>)}
        {channels.length === 0 && <p className="muted" style={{ padding: 8 }}>No channels yet.</p>}
      </nav>
      <section className="card" aria-labelledby="ch-h">
        {ch ? (
          <>
            <h2 id="ch-h"># {String(ch.data.name)}</h2>
            {ch.data.description ? <p className="muted" style={{ marginTop: -6 }}>{String(ch.data.description)}</p> : null}
            <ol className="msgs" tabIndex={0} aria-label="Messages">
              {msgs.map((m) => (
                <li key={m.id} className={m.createdBy === v.userId ? "me" : undefined}>
                  <small><b>{String(m.data.author_name ?? m.createdByName ?? "")}</b> · {dateTime(m.createdAt)}</small>
                  <span style={{ whiteSpace: "pre-wrap" }}>{String(m.data.body)}</span>
                </li>
              ))}
              {msgs.length === 0 && <li>No messages yet.</li>}
            </ol>
            {canPost && (
              <ActionForm action={postMessage.bind(null, org, ch.id)} resetOnOk className="stack">
                <label className="field" style={{ marginTop: 12 }}><span>Message</span><textarea className="inp" name="body" required maxLength={4000} rows={2} /></label>
                <div><Submit>Send</Submit></div>
              </ActionForm>
            )}
          </>
        ) : <h2 id="ch-h">No channel selected</h2>}
      </section>
    </div>
  );
}
