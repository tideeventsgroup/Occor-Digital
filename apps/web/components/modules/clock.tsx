import { can } from "@occur/permissions";
import { time } from "@/lib/format";
import { repo, viewerFor } from "@/lib/session";
import { ActionForm, Submit } from "@/components/forms";
import { clockIn, clockOut } from "@/app/o/[org]/apps/[key]/actions";

/** Clock in and out for the signed-in person. Location checks are applied at clock-in and clock-out only. */
export async function ClockPanel({ org, done }: { org: string; done?: string }) {
  const v = await viewerFor(org);
  const r = await repo();
  const sites = (await r.sites(v.org.id)).filter((s) => can(v.actor, "attendance.clock", { siteId: s.id }));
  if (!sites.length) return null;
  const open = await r.openTimeEntry(v.org.id);
  return (
    <section className="card clock" aria-labelledby="clock-h" style={{ marginBottom: 18 }}>
      <h2 id="clock-h">{open ? "You are on duty" : "Clock in"}</h2>
      <div role="status">
        {done === "in" && open && <p className="notice ok">Clocked in. Have a safe shift.</p>}
        {done === "out" && !open && <p className="notice ok">Clocked out. Your time has been sent for approval.</p>}
      </div>
      {open ? (
        <>
          <p className="big"><time dateTime={String(open.data.clock_in)}>{time(String(open.data.clock_in))}</time></p>
          <p className="muted">Clocked in at {sites.find((s) => s.id === open.siteId)?.name ?? "your site"}</p>
          <ActionForm action={clockOut.bind(null, org, open.id)} className="row" >
            <Submit>Clock out</Submit>
          </ActionForm>
        </>
      ) : (
        <ActionForm action={clockIn.bind(null, org)} className="stack">
          <label className="field" style={{ maxWidth: 360, margin: "0 auto", textAlign: "left" }}><span>Site</span>
            <select className="inp" name="site_id" defaultValue={sites[0]!.id}>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </label>
          <div><Submit>Clock in now</Submit></div>
        </ActionForm>
      )}
    </section>
  );
}
