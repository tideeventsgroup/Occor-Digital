import { notFound } from "next/navigation";
import { can } from "@occur/permissions";
import { CATEGORIES } from "@/lib/data/types";
import { dateTime } from "@/lib/format";
import { guard, repo } from "@/lib/session";
import { ActionForm, Submit } from "@/components/forms";
import { amendEntry, reviewEntry } from "../actions";

export const metadata = { title: "Occurrence entry" };

export default async function EntryPage({ params }: { params: Promise<{ org: string; entry: string }> }) {
  const { org, entry: id } = await params;
  const v = await guard(org, "occurrence.read");
  const found = await (await repo()).entry(v.org.id, id);
  if (!found) notFound();
  const { entry: e, amendments, reviews } = found;
  const canAmend = can(v.actor, "occurrence.entry.amend", { siteId: e.siteId, authorId: e.authorUserId });
  const canReview = can(v.actor, "occurrence.entry.review", { siteId: e.siteId });
  const latest = amendments.at(-1);

  return (
    <>
      <div className="crumbs"><a href={`/o/${org}`}>Launchpad</a> › <a href={`/o/${org}/occurrence?book=${e.bookId}`}>Occurrence</a> › Entry #{e.entryNo}</div>
      <div className="ph">
        <div><h1>Entry #{e.entryNo}</h1><p>{CATEGORIES[e.category]} · {e.authorName}</p></div>
        <div className="row">
          <span className="pill">Locked</span>
          {amendments.length > 0 && <span className="pill warn">Amended {amendments.length}×</span>}
          {reviews.length > 0 ? <span className="pill ok">Reviewed</span> : <span className="pill">To review</span>}
        </div>
      </div>
      <div className="grid2">
        <div className="stack">
          <section className="card">
            <h2>{latest ? "Current wording" : "Entry"}</h2>
            <p style={{ whiteSpace: "pre-wrap", margin: 0, fontSize: 15, lineHeight: "24px" }}>{latest ? latest.body : e.body}</p>
            {latest && (
              <details style={{ marginTop: 14 }}>
                <summary style={{ cursor: "pointer", fontWeight: 600 }}>Original entry, as first saved</summary>
                <p style={{ whiteSpace: "pre-wrap" }} className="muted">{e.body}</p>
              </details>
            )}
          </section>
          {amendments.length > 0 && (
            <section className="card">
              <h2>Amendments</h2>
              <ol className="stack" style={{ margin: 0, paddingLeft: 18 }}>
                {amendments.map((a) => (
                  <li key={a.id}><b>{a.authorName}</b> · <span className="muted">{dateTime(a.createdAt)}</span><br />Reason: {a.reason}<br /><span className="muted">{a.body}</span></li>
                ))}
              </ol>
            </section>
          )}
          {canAmend && (
            <section className="card">
              <h2>Add an amendment</h2>
              <ActionForm action={amendEntry.bind(null, org, e.id)} resetOnOk>
                <label className="field"><span>Reason</span><input className="inp" name="reason" required minLength={3} maxLength={500} placeholder="For example: wrong gate number" /></label>
                <label className="field"><span>Corrected text</span><textarea className="inp" name="body" required defaultValue={latest ? latest.body : e.body} /></label>
                <Submit>Add amendment</Submit>
              </ActionForm>
            </section>
          )}
        </div>
        <div className="stack">
          <section className="card">
            <h2>Record</h2>
            <dl className="kv">
              <dt>Happened</dt><dd>{dateTime(e.occurredAt)}</dd>
              <dt>Logged</dt><dd>{dateTime(e.recordedAt)}</dd>
              <dt>Written by</dt><dd>{e.authorName}</dd>
              <dt>Fingerprint</dt><dd className="hash">{e.contentHash}</dd>
              <dt>Chain</dt><dd className="hash">{e.chainHash}</dd>
            </dl>
          </section>
          <section className="card">
            <h2>Reviews</h2>
            {reviews.length === 0 && <p className="muted" style={{ marginTop: 0 }}>Not reviewed yet.</p>}
            <ul className="stack" style={{ margin: "0 0 12px", paddingLeft: 18 }}>
              {reviews.map((r) => <li key={r.id}><b>{r.reviewerName}</b> · <span className="muted">{dateTime(r.createdAt)}</span>{r.comment && <><br />{r.comment}</>}</li>)}
            </ul>
            {canReview && (
              <form action={reviewEntry.bind(null, org, e.id)} className="stack">
                <label className="field"><span>Comment (optional)</span><input className="inp" name="comment" maxLength={2000} /></label>
                <Submit>Mark as reviewed</Submit>
              </form>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
