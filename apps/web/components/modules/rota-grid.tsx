import { can, entityByKey, permKey } from "@occur/permissions";
import { addDays, hoursBetween, mondayOf, ukParts, weekDates, type Conflict } from "@occur/ops";
import { fromLocalInput, time } from "@/lib/format";
import { allConflicts } from "@/lib/rota";
import { repo, viewerFor } from "@/lib/session";
import { recordTarget } from "@/lib/target";
import { publishWeek } from "@/app/o/[org]/feature-actions";

const dayFmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const label = (d: string) => dayFmt.format(new Date(`${d}T12:00:00Z`));

/** Week rota: officers down the side, days across, with clashes, rest and licence checks on every shift. */
export async function RotaGrid({ org, week, site, published }: { org: string; week?: string; site?: string; published?: string }) {
  const v = await viewerFor(org);
  const r = await repo();
  const e = entityByKey("shifts")!;
  const sites = (await r.sites(v.org.id)).filter((s) => can(v.actor, permKey(e, "read"), { siteId: s.id }));
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const monday = mondayOf(week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : new Date());
  const days = weekDates(monday);
  const today = ukParts(new Date()).date;
  const siteId = site && siteName.has(site) ? site : "";
  const { shifts, employees, conflicts } = await allConflicts(v, r);
  const byShift = new Map<string, Conflict[]>();
  // Rota checks are for the people who plan the rota.
  const planner = can(v.actor, permKey(e, "manage"));
  if (planner) for (const c of conflicts) (byShift.get(c.shiftId) ?? byShift.set(c.shiftId, []).get(c.shiftId)!).push(c);

  const inWeek = shifts.filter((s) => { const d = ukParts(String(s.data.starts_at)).date; return d >= monday && d <= days[6]! && (!siteId || s.siteId === siteId) && s.status !== "cancelled"; });
  const names = new Map((employees ?? []).map((x) => [x.id, String(x.data.full_name)]));
  const rowIds = new Set<string>(inWeek.map((s) => (s.data.employee_id as string) ?? "").filter(Boolean));
  for (const x of employees ?? []) if (x.status === "active") rowIds.add(x.id);
  // People who cannot read the staff list (officers) see booked shifts in one row rather than unnamed rows.
  const named = employees !== null;
  const rows = named ? [...rowIds].sort((a, b) => (names.get(a) ?? "~").localeCompare(names.get(b) ?? "~")) : [];
  const createSites = sites.filter((s) => can(v.actor, permKey(e, "create"), { siteId: s.id }));
  const addSite = siteId && createSites.some((s) => s.id === siteId) ? siteId : createSites[0]?.id;
  const drafts = inWeek.filter((s) => s.status === "draft" && can(v.actor, permKey(e, "manage"), recordTarget(e, s)));
  const hours = Math.round(inWeek.reduce((h, s) => h + hoursBetween(String(s.data.starts_at), String(s.data.ends_at)), 0));
  const open = inWeek.filter((s) => !s.data.employee_id).length;
  const weekConflicts = inWeek.flatMap((s) => byShift.get(s.id) ?? []);
  const qs = (w: string) => `?week=${w}${siteId ? `&site=${siteId}` : ""}`;

  const cell = (emp: string | null | "*", d: string) => {
    const list = inWeek.filter((s) => (emp === "*" ? !!s.data.employee_id : ((s.data.employee_id as string) ?? null) === emp) && ukParts(String(s.data.starts_at)).date === d).sort((a, b) => String(a.data.starts_at).localeCompare(String(b.data.starts_at)));
    return (
      <td key={d}>
        {list.map((s) => {
          const c = byShift.get(s.id) ?? [];
          const tone = c.some((x) => x.blocking) ? " danger" : c.length ? " warn" : "";
          return (
            <a key={s.id} href={`/o/${org}/apps/scheduling/shifts/${s.id}`} className={`shift${s.status === "draft" ? " draft" : ""}${tone}`} title={c.map((x) => x.message).join(" ") || undefined}>
              <b>{time(String(s.data.starts_at))}–{time(String(s.data.ends_at))}</b>
              {String(s.data.post)}{!siteId && sites.length > 1 ? ` · ${siteName.get(s.siteId ?? "") ?? ""}` : ""}
              {s.status === "draft" && <><br /><small>Draft</small></>}
              {c.length > 0 && <><br /><small>{c.length} check{c.length > 1 ? "s" : ""} to look at</small></>}
            </a>
          );
        })}
        {addSite && emp !== "*" && (
          <a className="add" aria-label={`Add a shift on ${label(d)}${emp ? ` for ${names.get(emp) ?? "this officer"}` : ""}`}
            href={`/o/${org}/apps/scheduling/shifts/new?site_id=${addSite}&starts_at=${encodeURIComponent(fromLocalInput(`${d}T08:00`))}&ends_at=${encodeURIComponent(fromLocalInput(`${d}T20:00`))}${emp ? `&employee_id=${emp}` : ""}`}>+</a>
        )}
      </td>
    );
  };

  return (
    <section className="card" aria-labelledby="rota-h" style={{ marginBottom: 18 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2 id="rota-h" style={{ margin: 0 }}>Week of {label(monday)}</h2>
        <div className="row">
          <a className="btn" href={qs(addDays(monday, -7))} aria-label="Previous week">‹ Previous</a>
          <a className="btn" href={qs(mondayOf(new Date()))}>This week</a>
          <a className="btn" href={qs(addDays(monday, 7))} aria-label="Next week">Next ›</a>
        </div>
      </div>
      <div role="status">{published != null && <p className="notice ok" style={{ marginTop: 12 }}>{published === "0" ? "No draft shifts to publish." : `Published ${published} shift${published === "1" ? "" : "s"}. Officers can now see them.`}</p>}</div>
      <div className="row" style={{ justifyContent: "space-between", margin: "12px 0" }}>
        <form className="row" method="get">
          <input type="hidden" name="week" value={monday} />
          <label className="row" style={{ gap: 8 }}><span style={{ fontWeight: 600, fontSize: 13 }}>Site</span>
            <select className="inp" name="site" defaultValue={siteId} style={{ width: "auto" }}>
              <option value="">All sites</option>
              {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <button className="btn" type="submit">Show</button>
        </form>
        <div className="row">
          <span className="pill">{inWeek.length} shifts</span><span className="pill">{hours} hours</span>
          {open > 0 && <span className="pill warn">{open} open</span>}
          {weekConflicts.length > 0 && <span className="pill danger">{weekConflicts.length} check{weekConflicts.length > 1 ? "s" : ""}</span>}
          {drafts.length > 0 && (
            <form action={publishWeek.bind(null, org)}>
              <input type="hidden" name="week" value={monday} /><input type="hidden" name="site" value={siteId} />
              <button className="btn p" type="submit">Publish {drafts.length} draft{drafts.length > 1 ? "s" : ""}</button>
            </form>
          )}
        </div>
      </div>
      <div className="tw" tabIndex={0} aria-label="Week rota grid">
        <table className="rota">
          <thead><tr><th scope="col">Officer</th>{days.map((d) => <th key={d} scope="col" className={d === today ? "today" : undefined}>{label(d)}</th>)}</tr></thead>
          <tbody>
            <tr><th scope="row">Open shifts</th>{days.map((d) => cell(null, d))}</tr>
            {named ? rows.map((emp) => <tr key={emp}><th scope="row">{names.get(emp) ?? "Officer"}</th>{days.map((d) => cell(emp, d))}</tr>)
              : <tr><th scope="row">Booked shifts</th>{days.map((d) => cell("*", d))}</tr>}
          </tbody>
        </table>
      </div>
      {weekConflicts.length > 0 && (
        <details style={{ marginTop: 12 }}>
          <summary style={{ cursor: "pointer", fontWeight: 600 }}>Rota checks this week</summary>
          <ul style={{ lineHeight: "26px" }}>
            {inWeek.filter((s) => byShift.has(s.id)).map((s) => byShift.get(s.id)!.map((c, i) => (
              <li key={s.id + i}><a href={`/o/${org}/apps/scheduling/shifts/${s.id}`}>{names.get(String(s.data.employee_id)) ?? "Officer"}, {label(ukParts(String(s.data.starts_at)).date)} {time(String(s.data.starts_at))}</a>: {c.message}</li>
            )))}
          </ul>
        </details>
      )}
      <p className="faint" style={{ fontSize: 12, margin: "10px 0 0" }}>Checks: double booking (blocked), at least 11 hours rest between shifts, 48-hour weekly limit, and an in-date SIA licence for the post.</p>
    </section>
  );
}
