import { can, entityByKey, permKey, ROLE_LABELS, ROLES, scopeFor, type EntityDef } from "@occur/permissions";
import { ALLOWED_TYPES, MAX_UPLOAD_BYTES, payTotals, ukParts, addDays } from "@occur/ops";
import { dateTime } from "@/lib/format";
import { payLines } from "@/lib/payroll";
import { conflictsForShift } from "@/lib/rota";
import { repo } from "@/lib/session";
import type { RecordRow, Viewer } from "@/lib/data/types";
import { ActionForm, Submit } from "@/components/forms";
import { calculatePayRun, invoiceFromContract, inviteMember, setCaseInvestigator, uploadAttachment } from "@/app/o/[org]/feature-actions";

const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const money = (n: number) => `£${n.toFixed(2)}`;

/** Module-specific panels on a record page: files, rota checks, pay, invoices, case team, invitations. */
export async function RecordExtras({ org, moduleKey, e, row, v }: { org: string; moduleKey: string; e: EntityDef; row: RecordRow; v: Viewer }) {
  return (
    <>
      {e.key === "shifts" && <ShiftChecks v={v} row={row} />}
      {e.key === "pay_runs" && <PayRun org={org} v={v} row={row} />}
      {e.key === "contracts" && <ContractInvoice org={org} v={v} row={row} />}
      {e.key === "cases" && <CaseTeam org={org} v={v} row={row} />}
      {e.key === "employees" && <InviteEmployee org={org} v={v} row={row} />}
      {e.files && <Files org={org} moduleKey={moduleKey} e={e} row={row} v={v} />}
    </>
  );
}

async function Files({ org, moduleKey, e, row, v }: { org: string; moduleKey: string; e: EntityDef; row: RecordRow; v: Viewer }) {
  const files = await (await repo()).attachments(v.org.id, e.key, row.id);
  const canAdd = !!(scopeFor(v.actor, permKey(e, "create")) || scopeFor(v.actor, permKey(e, "manage")));
  if (!files.length && !canAdd) return null;
  return (
    <section className="card" aria-labelledby="files-h">
      <h2 id="files-h">Files <span className="pill">{files.length}</span></h2>
      {files.length > 0 ? (
        <ul className="files">
          {files.map((f) => (
            <li key={f.id}>
              <div>
                {f.scanStatus === "clean" ? <a href={`/o/${org}/files/${f.id}`}>{f.fileName}</a> : <b>{f.fileName}</b>}
                <small className="muted"> · {kb(f.sizeBytes)} · {f.uploadedByName ?? "Someone"} · {dateTime(f.createdAt)}</small>
                <br /><small className="faint mono" title="SHA-256 fingerprint">SHA-256 {f.sha256.slice(0, 16)}…</small>
              </div>
              {f.scanStatus === "clean" ? <span className="pill ok">Checked</span> : f.scanStatus === "pending" ? <span className="pill warn">Waiting for scan</span> : <span className="pill danger">Blocked</span>}
            </li>
          ))}
        </ul>
      ) : <p className="muted" style={{ marginTop: 0 }}>No files yet.</p>}
      {canAdd && (
        <ActionForm action={uploadAttachment.bind(null, org, moduleKey, e.key, row.id)} resetOnOk className="stack">
          <label className="field"><span>Attach a file</span>
            <input className="inp" type="file" name="file" required accept={Object.values(ALLOWED_TYPES).flatMap((t) => t.ext.map((x) => `.${x}`)).join(",")} aria-describedby="files-hint" />
            <small id="files-hint">Photos, PDF, video, text, Word or Excel, up to {MAX_UPLOAD_BYTES / 1024 / 1024} MB. Files are checked for malware, fingerprinted and every download is logged.</small>
          </label>
          <div><Submit>Upload</Submit></div>
        </ActionForm>
      )}
    </section>
  );
}

async function ShiftChecks({ v, row }: { v: Viewer; row: RecordRow }) {
  if (!row.data.employee_id) return <section className="card" aria-labelledby="rc-h"><h2 id="rc-h">Rota checks</h2><p className="muted" style={{ margin: 0 }}>Open shift: nobody is booked yet.</p></section>;
  const c = await conflictsForShift(v, await repo(), { id: row.id, employeeId: String(row.data.employee_id), siteId: row.siteId ?? "", post: String(row.data.post), startsAt: String(row.data.starts_at), endsAt: String(row.data.ends_at), status: row.status });
  return (
    <section className="card" aria-labelledby="rc-h">
      <h2 id="rc-h">Rota checks</h2>
      {c.length === 0 ? <p className="notice ok" style={{ margin: 0 }}>No clashes, enough rest and the right licence.</p> : (
        <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {c.map((x, i) => <li key={i} className={`notice ${x.blocking ? "danger" : "warn"}`}>{x.message}</li>)}
        </ul>
      )}
    </section>
  );
}

async function PayRun({ org, v, row }: { org: string; v: Viewer; row: RecordRow }) {
  const { lines, names, hasBaseRate } = await payLines(v.org.id, row);
  const t = payTotals(lines);
  const canCalc = row.status === "draft" && can(v.actor, permKey(entityByKey("pay_runs")!, "manage"));
  return (
    <section className="card" aria-labelledby="pay-h">
      <h2 id="pay-h">Pay calculation</h2>
      <p className="muted" style={{ marginTop: 0 }}>From approved time records between {String(row.data.period_start)} and {String(row.data.period_end)}, using your pay rules and {String(row.data.bank_holidays ?? "Scotland")} bank holidays. Breaks are unpaid; the highest premium applies, they do not stack.</p>
      {!hasBaseRate && <p className="notice warn">Add a Base rate pay rule (or hourly rates on employees) so hours can be priced.</p>}
      {lines.length === 0 ? <p className="muted">No approved hours in this period yet.</p> : (
        <div className="tw" tabIndex={0} aria-label="Pay by person">
          <table className="t">
            <thead><tr><th scope="col">Employee</th><th scope="col">Hours</th><th scope="col">Nights</th><th scope="col">Weekend</th><th scope="col">Bank hol.</th><th scope="col">Overtime</th><th scope="col">Rate</th><th scope="col">Gross</th></tr></thead>
            <tbody>
              {lines.map((l) => <tr key={l.employeeId}><td>{names.get(l.employeeId) ?? "Employee"}</td><td>{l.hours}</td><td>{l.nightHours}</td><td>{l.weekendHours}</td><td>{l.bankHolidayHours}</td><td>{l.overtimeHours}</td><td>{money(l.rate)}</td><td><b>{money(l.gross)}</b></td></tr>)}
              <tr><td><b>Total</b></td><td><b>{t.hours}</b></td><td colSpan={5} /><td><b>{money(t.gross)}</b></td></tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="row" style={{ marginTop: 12 }}>
        {canCalc && <ActionForm action={calculatePayRun.bind(null, org, row.id)} className="row"><Submit>Calculate and save totals</Submit></ActionForm>}
        {lines.length > 0 && <a className="btn" href={`/o/${org}/apps/payroll/pay_runs/${row.id}/csv`} download>Download payroll file (CSV)</a>}
      </div>
    </section>
  );
}

async function ContractInvoice({ org, v, row }: { org: string; v: Viewer; row: RecordRow }) {
  if (!can(v.actor, permKey(entityByKey("invoices")!, "create"))) return null;
  const today = ukParts(new Date()).date;
  const first = today.slice(0, 8) + "01";
  const lastStart = addDays(first, -1).slice(0, 8) + "01";
  return (
    <section className="card" aria-labelledby="inv-h">
      <h2 id="inv-h">Invoice delivered hours</h2>
      <p className="muted" style={{ marginTop: 0 }}>Counts approved hours at this contract's site in the period, at {row.data.charge_rate ? money(Number(row.data.charge_rate)) : "the charge rate"} an hour, plus VAT at 20%. Creates a draft invoice you can check before sending.</p>
      <ActionForm action={invoiceFromContract.bind(null, org, row.id)}>
        <div className="fgrid">
          <label className="field"><span>Period from</span><input className="inp" type="date" name="period_start" required defaultValue={lastStart} /></label>
          <label className="field"><span>Period to</span><input className="inp" type="date" name="period_end" required defaultValue={addDays(first, -1)} /></label>
        </div>
        <div><Submit>Create draft invoice</Submit></div>
      </ActionForm>
    </section>
  );
}

async function CaseTeam({ org, v, row }: { org: string; v: Viewer; row: RecordRow }) {
  const r = await repo();
  const team = await r.caseTeam(v.org.id, row.id);
  const assign = can(v.actor, "cases.assign");
  const all = assign ? await r.investigators(v.org.id) : [];
  return (
    <section className="card" aria-labelledby="team-h">
      <h2 id="team-h">Investigators</h2>
      <p className="muted" style={{ marginTop: 0 }}>Investigators only see the cases they are assigned to, with their evidence and linked incidents.</p>
      {team.length === 0 && !assign && <p className="muted">Nobody is assigned yet.</p>}
      <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {(assign ? all : team).map((m) => {
          const on = team.some((t) => t.id === m.id);
          return (
            <li key={m.id} className="row" style={{ justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--line-2)" }}>
              <span><b>{m.name}</b> {on && <span className="pill ok">Assigned</span>}</span>
              {assign && (
                <form action={setCaseInvestigator.bind(null, org, row.id)}>
                  <input type="hidden" name="membership_id" value={m.id} />
                  <input type="hidden" name="assigned" value={on ? "0" : "1"} />
                  <button className={`btn${on ? " danger" : ""}`} type="submit">{on ? "Remove" : "Assign"}</button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
      {assign && all.length === 0 && <p className="muted">Nobody has the Investigator role yet. Invite one from Control Centre, Users and roles.</p>}
    </section>
  );
}

async function InviteEmployee({ org, v, row }: { org: string; v: Viewer; row: RecordRow }) {
  if (!can(v.actor, "users.manage")) return null;
  if (row.data.user_id) return <section className="card" aria-labelledby="acc-h"><h2 id="acc-h">Sign-in account</h2><p className="notice ok" style={{ margin: 0 }}>Linked. This person can sign in to OCCUR.</p></section>;
  const r = await repo();
  const [pending, sites] = await Promise.all([r.invitations(v.org.id), r.sites(v.org.id)]);
  const inv = pending.find((i) => i.employeeId === row.id && i.status === "pending");
  return (
    <section className="card" aria-labelledby="acc-h">
      <h2 id="acc-h">Sign-in account</h2>
      {inv ? (
        <p className="notice" style={{ margin: 0 }}>Invited {inv.email} on {dateTime(inv.createdAt)}. Their account links here when they accept.{inv.demoLink ? <> <a href={inv.demoLink}>Open the invitation link</a>.</> : null}</p>
      ) : !row.data.email ? <p className="muted" style={{ margin: 0 }}>Add an email address to invite this person to sign in.</p> : (
        <ActionForm action={inviteMember.bind(null, org)}>
          <input type="hidden" name="email" value={String(row.data.email)} />
          <input type="hidden" name="employee_id" value={row.id} />
          <p className="muted" style={{ margin: 0 }}>Send {String(row.data.email)} an invitation. When they accept, their account is linked to this record automatically.</p>
          <div className="fgrid">
            <label className="field"><span>Role</span>
              <select className="inp" name="role" defaultValue="officer">{ROLES.filter((x) => !x.startsWith("client_") && x !== "owner").map((x) => <option key={x} value={x}>{ROLE_LABELS[x]}</option>)}</select>
            </label>
            <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}><legend style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>Sites</legend>
              {sites.map((s) => <label key={s.id} className="check"><input type="checkbox" name="site_ids" value={s.id} /> <span>{s.name}</span></label>)}
            </fieldset>
          </div>
          <div><Submit>Send invitation</Submit></div>
        </ActionForm>
      )}
    </section>
  );
}
