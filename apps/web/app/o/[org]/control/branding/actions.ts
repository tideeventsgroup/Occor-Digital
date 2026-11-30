"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { normalise, publishProblems } from "@occur/branding";
import { guard, repo } from "@/lib/session";

type S = { error?: string; ok?: string } | undefined;

export async function saveBranding(org: string, _p: S, form: FormData): Promise<S> {
  const v = await guard(org, "org.branding.manage");
  let raw: unknown;
  try { raw = JSON.parse(String(form.get("config") ?? "{}")); } catch { return { error: "The branding could not be read." }; }
  const cfg = normalise(raw);
  const r = await repo();
  await r.saveBrandingDraft(v.org.id, cfg);
  if (form.get("intent") === "publish") {
    const problems = publishProblems(cfg);
    if (problems.length) { revalidatePath(`/o/${org}/control/branding`); return { error: `Saved as a draft but not published. ${problems.join(" ")}` }; }
    const n = await r.publishBranding(v.org.id);
    revalidatePath(`/o/${org}`, "layout");
    redirect(`/o/${org}/control/branding?published=${n}`);
  }
  revalidatePath(`/o/${org}/control/branding`);
  return { ok: "Draft saved. Only admins can see it until you publish." };
}

export async function discardBranding(org: string) {
  const v = await guard(org, "org.branding.manage");
  await (await repo()).discardBrandingDraft(v.org.id);
  revalidatePath(`/o/${org}/control/branding`);
}

export async function restoreBranding(org: string, version: number) {
  const v = await guard(org, "org.branding.manage");
  await (await repo()).restoreBranding(v.org.id, version);
  revalidatePath(`/o/${org}/control/branding`);
}

export async function resetToOccur(org: string) {
  const v = await guard(org, "org.branding.manage");
  const r = await repo();
  const cur = (await r.brandingAdmin(v.org.id)).published;
  // Restore default keeps the organisation's identity text.
  await r.saveBrandingDraft(v.org.id, normalise({ displayName: cur.displayName, legalName: cur.legalName, login: { supportEmail: cur.login.supportEmail } }));
  revalidatePath(`/o/${org}/control/branding`);
}
