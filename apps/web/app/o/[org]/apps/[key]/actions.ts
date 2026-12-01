"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, canMove, entityByKey, parseRecordInput, permKey, type EntityDef } from "@occur/permissions";
import { fromLocalInput } from "@/lib/format";
import { guard, repo, viewerFor } from "@/lib/session";
import { recordTarget } from "@/lib/target";
import { conflictsForShift } from "@/lib/rota";
import type { RecordData } from "@occur/permissions";
import type { Viewer } from "@/lib/data/types";

/** Rota rule: an officer cannot be booked on two shifts at once. Other checks are warnings shown on the shift. */
async function doubleBooking(v: Viewer, id: string, siteId: string | null | undefined, d: RecordData): Promise<string | null> {
  if (!d.employee_id || !d.starts_at || !d.ends_at) return null;
  const c = await conflictsForShift(v, await repo(), { id, employeeId: String(d.employee_id), siteId: siteId ?? "", post: String(d.post ?? ""), startsAt: String(d.starts_at), endsAt: String(d.ends_at) });
  return c.find((x) => x.blocking)?.message.replace("Double booked", "This officer is already booked") ?? null;
}

export type FormState = { error?: string; ok?: string } | undefined;

const friendly = (err: unknown) =>
  err instanceof Error && !/not ?found|permission|row-level|violates/i.test(err.message) ? err.message : "That could not be saved. You may not have access to it.";

function entityIn(key: string, entity: string): EntityDef {
  const e = entityByKey(entity);
  if (!e || e.module !== key) throw new Error("Not found");
  return e;
}

const target = recordTarget;

export async function createRecord(org: string, key: string, entity: string, _prev: FormState, form: FormData): Promise<FormState> {
  const e = entityIn(key, entity);
  const raw = Object.fromEntries(form);
  const siteId = e.siteScoped ? String(raw.site_id ?? "") : null;
  if (e.siteScoped && !siteId) return { error: "Choose a site." };
  const v = await guard(org, permKey(e, "create"), { siteId: siteId ?? undefined });
  if (e.fields.some((f) => f.key === "author_name")) raw.author_name = v.name; // never trust a typed author
  const parsed = parseRecordInput(e, raw, { toIso: fromLocalInput });
  if (!parsed.ok) return { error: parsed.error };
  if (e.key === "shifts") { const clash = await doubleBooking(v, "new", siteId, parsed.data); if (clash) return { error: clash }; }
  let id: string;
  try {
    id = (await (await repo()).createRecord(v.org.id, e.key, { siteId, data: parsed.data })).id;
  } catch (err) {
    return { error: friendly(err) };
  }
  revalidatePath(`/o/${org}/apps/${key}`, "layout");
  redirect(`/o/${org}/apps/${key}/${e.key}/${id}?saved=1`);
}

export async function updateRecord(org: string, key: string, entity: string, id: string, _prev: FormState, form: FormData): Promise<FormState> {
  const e = entityIn(key, entity);
  const v = await viewerFor(org);
  const r = await repo();
  const row = await r.getRecord(v.org.id, e.key, id);
  if (!row) return { error: "Record not found." };
  await guard(org, permKey(e, "manage"), target(e, row));
  const raw: Record<string, unknown> = Object.fromEntries(form);
  if (e.fields.some((f) => f.key === "author_name")) raw.author_name = row.data.author_name;
  const parsed = parseRecordInput(e, raw, { toIso: fromLocalInput });
  if (!parsed.ok) return { error: parsed.error };
  if (e.key === "shifts") { const clash = await doubleBooking(v, id, row.siteId, parsed.data); if (clash) return { error: clash }; }
  try {
    await r.updateRecord(v.org.id, e.key, id, parsed.data);
  } catch (err) {
    return { error: friendly(err) };
  }
  revalidatePath(`/o/${org}/apps/${key}`, "layout");
  return { ok: "Changes saved." };
}

export async function setStatus(org: string, key: string, entity: string, id: string, form: FormData) {
  const e = entityIn(key, entity);
  const to = String(form.get("status") ?? "");
  const v = await viewerFor(org);
  const r = await repo();
  const row = await r.getRecord(v.org.id, e.key, id);
  if (!row || !canMove(e, row.status, to) || !can(v.actor, permKey(e, "manage"), target(e, row))) redirect(`/o/${org}/apps/${key}/${e.key}/${id}`);
  await r.setRecordStatus(v.org.id, e.key, id, to);
  revalidatePath(`/o/${org}/apps/${key}`, "layout");
  redirect(`/o/${org}/apps/${key}/${e.key}/${id}?moved=${encodeURIComponent(to)}`);
}

export async function setArchived(org: string, key: string, entity: string, id: string, form: FormData) {
  const e = entityIn(key, entity);
  const archived = form.get("archived") === "1";
  const v = await viewerFor(org);
  const r = await repo();
  const row = await r.getRecord(v.org.id, e.key, id);
  if (!row || !can(v.actor, permKey(e, "manage"), target(e, row))) redirect(`/o/${org}/apps/${key}/${e.key}`);
  await r.setArchived(v.org.id, e.key, id, archived);
  revalidatePath(`/o/${org}/apps/${key}`, "layout");
  redirect(archived ? `/o/${org}/apps/${key}/${e.key}?archived=1` : `/o/${org}/apps/${key}/${e.key}/${id}`);
}

/* ---------- attendance ---------- */
export async function clockIn(org: string, _prev: FormState, form: FormData): Promise<FormState> {
  const siteId = String(form.get("site_id") ?? "");
  const v = await guard(org, "attendance.clock", { siteId });
  try {
    await (await repo()).clockIn(v.org.id, siteId, (form.get("shift_id") as string) || null);
  } catch (err) {
    return { error: friendly(err) };
  }
  revalidatePath(`/o/${org}/apps/attendance`, "layout");
  redirect(`/o/${org}/apps/attendance?clock=in`);
}

export async function clockOut(org: string, entryId: string, _prev: FormState): Promise<FormState> {
  const v = await guard(org, "attendance.clock");
  try {
    await (await repo()).clockOut(v.org.id, entryId);
  } catch (err) {
    return { error: friendly(err) };
  }
  revalidatePath(`/o/${org}/apps/attendance`, "layout");
  redirect(`/o/${org}/apps/attendance?clock=out`);
}

/* ---------- connect ---------- */
export async function postMessage(org: string, channelId: string, _prev: FormState, form: FormData): Promise<FormState> {
  const e = entityByKey("messages")!;
  const v = await guard(org, permKey(e, "create"));
  const parsed = parseRecordInput(e, { channel_id: channelId, body: form.get("body"), author_name: v.name });
  if (!parsed.ok) return { error: parsed.error };
  try {
    await (await repo()).createRecord(v.org.id, "messages", { data: parsed.data });
  } catch (err) {
    return { error: friendly(err) };
  }
  revalidatePath(`/o/${org}/apps/connect`, "layout");
  return { ok: "Sent." };
}
