import { notFound } from "next/navigation";
import { can, permKey, type RecordData } from "@occur/permissions";
import { localInput } from "@/lib/format";
import { base, entityContext, lookupsFor } from "@/lib/records";
import { ActionForm, Submit } from "@/components/forms";
import { RecordFields } from "@/components/record-fields";
import { createRecord } from "../../actions";

export default async function NewRecord({ params, searchParams }: { params: Promise<{ org: string; key: string; entity: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { org, key, entity } = await params;
  const sp = await searchParams;
  const { v, r, e } = await entityContext(org, key, entity);
  const sites = e.siteScoped ? (await r.sites(v.org.id)).filter((s) => can(v.actor, permKey(e, "create"), { siteId: s.id })) : undefined;
  if (e.siteScoped ? !sites?.length : !can(v.actor, permKey(e, "create"))) notFound();
  const lookups = await lookupsFor(v.org.id, e, (p) => can(v.actor, p));
  const values: RecordData = {};
  for (const f of e.fields) {
    if (sp[f.key]) values[f.key] = sp[f.key]!; // prefill from a parent record, e.g. ?client_id=
    else if (f.required && f.type === "datetime") values[f.key] = new Date().toISOString();
    else if (f.required && f.type === "date") values[f.key] = localInput().slice(0, 10);
  }
  return (
    <section className="card" aria-labelledby="new-h" style={{ maxWidth: 820 }}>
      <h2 id="new-h">New {e.singular.toLowerCase()}</h2>
      <ActionForm action={createRecord.bind(null, org, key, e.key)}>
        <RecordFields e={e} values={values} lookups={lookups} sites={sites} siteId={sp.site_id} hide={["author_name"]} />
        <p className="faint" style={{ margin: 0, fontSize: 12 }}>Fields marked * are required. Every change is recorded in the audit log.</p>
        <div className="row"><Submit>Save {e.singular.toLowerCase()}</Submit><a className="btn" href={`${base(org, key)}/${e.key}`}>Cancel</a></div>
      </ActionForm>
    </section>
  );
}
