import { can } from "@occur/permissions";
import { CATEGORIES } from "@/lib/data/types";
import { localInput, time, day } from "@/lib/format";
import { Icon } from "@/lib/icon";
import { guard, repo } from "@/lib/session";
import { ActionForm, Submit } from "@/components/forms";
import { submitEntry, verifyBook } from "./actions";
import { Live } from "@/components/live";

export const metadata = { title: "Occurrence book" };

export default async function OccurrenceBook({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ book?: string }> }) {
  const { org } = await params;
  const { book: bookParam } = await searchParams;
  const v = await guard(org, "occurrence.read");
  const r = await repo();
  const books = await r.books(v.org.id);
  const book = books.find((b) => b.id === bookParam) ?? books[0];
  const entries = book ? await r.entries(v.org.id, book.id) : [];
  const canWrite = book ? can(v.actor, "occurrence.entry.create", { siteId: book.siteId }) : false;
  const today = new Date().toISOString();

  return (
    <>
      <div className="crumbs"><a href={`/o/${org}`}>Launchpad</a> › Occurrence</div>
      <div className="ph">
        <div>
          <h1>Occurrence book</h1>
          <p>{book ? `${book.siteName} · ${book.name} · ${day(today)}` : "No books you can open yet"}</p>
        </div>
        <Live org={org} />
        {book && (
          <ActionForm action={verifyBook.bind(null, org, book.id)} className="row">
            <Submit primary={false}><Icon name="lock" size={16} /> Verify book</Submit>
          </ActionForm>
        )}
      </div>

      {books.length > 1 && (
        <nav className="tabs" aria-label="Books">
          {books.map((b) => (
            <a key={b.id} href={`/o/${org}/occurrence?book=${b.id}`} aria-current={b.id === book?.id ? "page" : undefined}>{b.siteName}</a>
          ))}
        </nav>
      )}

      <div className="grid2">
        <section className="card" aria-labelledby="entries-h">
          <h2 id="entries-h">Entries <span className="pill">{entries.length}</span></h2>
          {entries.length === 0 && <p className="muted">No entries yet.</p>}
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {entries.map((e) => (
              <li key={e.id}>
                <a className="entry" href={`/o/${org}/occurrence/${e.id}`}>
                  <span className="no">#{e.entryNo}</span>
                  <span className="when"><time dateTime={e.occurredAt}>{time(e.occurredAt)}</time><br /><small className="faint">logged {time(e.recordedAt)}</small></span>
                  <span><span className="pill brand">{CATEGORIES[e.category]}</span><br /><span style={{ display: "block", marginTop: 6 }}>{e.body}</span><small className="muted">{e.authorName}</small></span>
                  <span className="tag row" style={{ gap: 6 }}>
                    {e.amendments > 0 && <span className="pill warn">Amended</span>}
                    {e.reviewed ? <span className="pill ok">Reviewed</span> : <span className="pill">To review</span>}
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </section>

        {book && canWrite && (
          <section className="card" aria-labelledby="new-h">
            <h2 id="new-h">New entry</h2>
            <ActionForm action={submitEntry.bind(null, org)} resetOnOk>
              <input type="hidden" name="bookId" value={book.id} />
              <label className="field"><span>Category</span>
                <select className="inp" name="category" defaultValue="patrol">
                  {Object.entries(CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label className="field"><span>When it happened</span>
                <input className="inp" type="datetime-local" name="occurredAt" defaultValue={localInput()} required />
                <small>The time it was logged is added automatically.</small>
              </label>
              <label className="field"><span>What happened</span>
                <textarea className="inp" name="body" required minLength={3} maxLength={8000} placeholder="Facts only: who, what, where, what you did." />
              </label>
              <p className="faint" style={{ margin: 0, fontSize: 12 }}>Once saved, an entry is numbered and locked. Corrections are added as amendments beside the original.</p>
              <Submit>Save entry</Submit>
            </ActionForm>
          </section>
        )}
      </div>
    </>
  );
}
