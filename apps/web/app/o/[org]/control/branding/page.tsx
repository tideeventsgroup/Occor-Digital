import { dateTime } from "@/lib/format";
import { guard, repo } from "@/lib/session";
import { BrandingEditor } from "@/components/branding-editor";
import { discardBranding, resetToOccur, restoreBranding, saveBranding } from "./actions";

export const metadata = { title: "Branding" };

export default async function Branding({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ published?: string }> }) {
  const { org } = await params;
  const { published } = await searchParams;
  const v = await guard(org, "org.branding.manage");
  const b = await (await repo()).brandingAdmin(v.org.id);
  return (
    <>
      <div className="ph">
        <div><h1>Branding and white-label</h1><p>Your logo, colours, sign-in page and Launchpad. Changes stay a draft until you publish. Only {v.org.name} admins can see or change this.</p></div>
        <div className="row">
          <span className="pill ok">Live: version {b.version}</span>
          {b.draft && <span className="pill warn">Draft waiting</span>}
        </div>
      </div>
      {published && Number(published) === b.version && (
        <p className="notice ok" role="status" style={{ margin: "0 0 16px" }}>Published as version {b.version}. Everyone in {v.org.name} now sees it.</p>
      )}
      <BrandingEditor key={JSON.stringify(b.draft ?? b.published)} initial={b.draft ?? b.published} hasDraft={Boolean(b.draft)} save={saveBranding.bind(null, org)} />
      <div className="grid2" style={{ marginTop: 20 }}>
        <section className="card">
          <h2>History</h2>
          {b.history.length === 0 ? <p className="muted" style={{ margin: 0 }}>No earlier versions yet.</p> : (
            <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {b.history.map((h) => (
                <li key={h.version} className="row" style={{ justifyContent: "space-between" }}>
                  <span><b>Version {h.version}</b> · <span className="muted">{dateTime(h.publishedAt)}{h.publishedBy ? ` · ${h.publishedBy}` : ""}</span></span>
                  {h.version !== b.version && (
                    <form action={restoreBranding.bind(null, org, h.version)}><button className="btn" type="submit">Restore to draft</button></form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Other actions</h2>
          {b.draft && <form action={discardBranding.bind(null, org)}><button className="btn" type="submit">Discard draft</button></form>}
          <form action={resetToOccur.bind(null, org)}><button className="btn" type="submit">Restore OCCUR default (as a draft)</button></form>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Restoring the default keeps your company name and support details.</p>
        </section>
      </div>
    </>
  );
}
