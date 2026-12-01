"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { privileged } from "@/lib/db";
import { authMode } from "@/lib/env";
import { identity } from "@/lib/session";

export type Result = { error?: string };

const problem = (e: unknown, fallback: string) => {
  const m = (e as { body?: { message?: string }; message?: string })?.body?.message ?? (e as Error)?.message;
  return typeof m === "string" && m.length < 200 ? m : fallback;
};

/** A signed-in person founds a new company and becomes its owner. */
export async function createCompany(company: string): Promise<Result> {
  if (authMode !== "live") return { error: "Not available in demo mode." };
  const who = await identity();
  if (!who) return { error: "Your session ended. Sign in again." };
  const name = company.trim();
  if (name.length < 2 || name.length > 120) return { error: "Enter your company name." };
  let slug: string;
  try {
    slug = (await privileged((q) => q(`select public.create_organisation($1, $2, $3, $4) as slug`, [who.userId, name, who.name, who.email ?? ""])))[0]!.slug;
  } catch (e) {
    return { error: problem(e, "We could not create the company. Try again.") };
  }
  redirect(`/o/${slug}`);
}

export interface InviteInfo { email: string; orgName: string; hasAccount: boolean }

/** What an invitation link is for. Only people holding the link can see this. */
export async function inviteInfo(token: string): Promise<InviteInfo | null> {
  if (!/^[a-f0-9]{20,64}$/.test(token)) return null;
  const rows = await privileged((q) => q(`select i.email, o.name as org_name, exists (select 1 from public."user" u where lower(u.email) = i.email) as has_account
    from public.invitations i join public.organisations o on o.id = i.organisation_id where i.token = $1 and i.status = 'pending'`, [token]));
  const r = rows[0];
  return r ? { email: r.email, orgName: r.org_name, hasAccount: r.has_account } : null;
}

/**
 * Accepts an invitation. A signed-in person must be the invited address. Someone new sets their name,
 * username and password here: holding the emailed link proves they own the address.
 */
export async function acceptInvitation(token: string, _prev: Result, form: FormData): Promise<Result> {
  if (authMode !== "live") return { error: "Not available in demo mode." };
  const info = await inviteInfo(token);
  if (!info) return { error: "This invitation is not valid, has expired or has already been used." };
  let who = await identity();
  if (who && who.email?.toLowerCase() !== info.email) return { error: `You are signed in as ${who.email}. This invitation is for ${info.email}. Sign out first.` };
  if (!who) {
    if (info.hasAccount) return { error: "An account already exists for this address. Sign in to accept." };
    const name = String(form.get("name") ?? "").trim(), username = String(form.get("username") ?? "").trim(), password = String(form.get("password") ?? "");
    if (name.length < 2) return { error: "Enter your name." };
    try {
      await auth().api.signUpEmail({ body: { email: info.email, password, name, username }, headers: await headers() });
    } catch (e) {
      return { error: problem(e, "We could not create your account.") };
    }
    who = await identity();
    if (!who) {
      // The sign-up cookie is only readable on the next request.
      const u = (await privileged((q) => q(`select id, name from public."user" where email = $1`, [info.email])))[0];
      if (!u) return { error: "We could not create your account." };
      who = { userId: u.id, name: u.name, email: info.email };
    }
  }
  const slug = (await privileged((q) => q(`select public.accept_invitation($1, $2, $3, $4) as slug`, [token, who!.userId, who!.name, who!.email])))[0]?.slug;
  if (!slug) return { error: "This invitation could not be accepted. Ask your company admin to send a new one." };
  redirect(`/o/${slug}`);
}
