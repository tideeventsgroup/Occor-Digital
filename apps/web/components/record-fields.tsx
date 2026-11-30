import type { EntityDef, FieldDef, RecordData } from "@occur/permissions";
import { localInput } from "@/lib/format";
import type { Lookups } from "@/lib/records";

const INPUT: Partial<Record<FieldDef["type"], string>> = { text: "text", email: "email", phone: "tel", number: "number", money: "number", date: "date", datetime: "datetime-local" };

/** Form fields for any record type, from its field definitions. Server-rendered; validation runs again on the server. */
export function RecordFields({ e, values = {}, lookups, sites, siteId, hide = [] }: {
  e: EntityDef; values?: RecordData; lookups: Lookups; sites?: { id: string; name: string }[]; siteId?: string | null; hide?: string[];
}) {
  return (
    <div className="fgrid">
      {e.siteScoped && sites && (
        <label className="field wide"><span>Site</span>
          <select className="inp" name="site_id" required defaultValue={siteId ?? sites[0]?.id}>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      )}
      {e.fields.filter((f) => !hide.includes(f.key)).map((f) => <Field key={f.key} f={f} value={values[f.key]} lookups={lookups} />)}
    </div>
  );
}

function Field({ f, value, lookups }: { f: FieldDef; value: unknown; lookups: Lookups }) {
  const id = `f-${f.key}`;
  const req = f.required ? <span aria-hidden="true"> *</span> : null;
  const hint = f.hint ? <small id={`${id}-h`}>{f.hint}</small> : null;
  const described = f.hint ? `${id}-h` : undefined;
  if (f.type === "boolean") {
    return (
      <div className="field wide">
        <input type="hidden" name={`${f.key}__present`} value="1" />
        <label className="check"><input type="checkbox" name={f.key} defaultChecked={!!value} aria-describedby={described} /> <span>{f.label}</span></label>
        {hint}
      </div>
    );
  }
  if (f.type === "longtext") {
    return (
      <label className="field wide"><span>{f.label}{req}</span>
        <textarea className="inp" id={id} name={f.key} required={f.required} maxLength={20000} defaultValue={value == null ? "" : String(value)} aria-describedby={described} />
        {hint}
      </label>
    );
  }
  if (f.type === "select" || f.type === "ref") {
    const opts = f.type === "select" ? f.options!.map((o) => [o, o] as const) : [...(lookups[f.ref!] ?? new Map()).entries()];
    return (
      <label className="field"><span>{f.label}{req}</span>
        <select className="inp" id={id} name={f.key} required={f.required} defaultValue={value == null ? "" : String(value)} aria-describedby={described}>
          {!f.required || value == null ? <option value="">{f.required ? "Choose…" : "None"}</option> : null}
          {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {hint}
      </label>
    );
  }
  const type = INPUT[f.type] ?? "text";
  let dv = value == null ? "" : String(value);
  if (f.type === "datetime" && dv) dv = localInput(new Date(dv));
  return (
    <label className="field"><span>{f.label}{req}</span>
      <input className="inp" id={id} name={f.key} type={type} required={f.required} defaultValue={dv} aria-describedby={described}
        step={f.type === "money" ? "0.01" : f.type === "number" ? "any" : undefined} min={f.type === "money" || f.type === "number" ? 0 : undefined}
        maxLength={type === "text" || type === "tel" || type === "email" ? 500 : undefined} />
      {hint}
    </label>
  );
}
