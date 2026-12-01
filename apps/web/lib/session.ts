import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { requirePermission, type PermissionKey, type Target } from "@occur/permissions";
import { authMode, dataMode } from "./env";
import { demoRepo } from "./data/demo";
import { supabaseRepo } from "./data/supabase";
import type { Repository, Viewer } from "./data/types";

export const DEMO_COOKIE = "occur-demo-user";

interface Identity { userId: string; name: string; email?: string | null; getToken: () => Promise<string | null> }

/** Who is signed in (Clerk, or the demo persona cookie). */
export const identity = cache(async (): Promise<Identity | null> => {
  if (authMode === "clerk") {
    const { auth, currentUser } = await import("@clerk/nextjs/server");
    const a = await auth({ treatPendingAsSignedOut: false });
    if (!a.userId) return null;
    const u = await currentUser();
    return {
      userId: a.userId,
      name: [u?.firstName, u?.lastName].filter(Boolean).join(" ") || u?.username || "Signed in",
      email: u?.primaryEmailAddress?.emailAddress,
      getToken: () => a.getToken(),
    };
  }
  const id = (await cookies()).get(DEMO_COOKIE)?.value;
  if (!id) return null;
  return { userId: id, name: id, getToken: async () => null };
});

export const repo = cache(async (): Promise<Repository> => {
  const who = await identity();
  return dataMode === "supabase" && who ? supabaseRepo(who.getToken, who.userId) : demoRepo(who?.userId ?? null);
});

/**
 * Resolves the organisation from the URL slug and re-checks membership on every request.
 * A user in two companies can have two tabs open safely. Unknown or foreign orgs 404.
 */
export const viewerFor = cache(async (orgSlug: string): Promise<Viewer> => {
  const who = await identity();
  if (!who) redirect("/sign-in");
  const r = await repo();
  const org = await r.orgBySlug(orgSlug);
  if (!org) notFound();
  const member = await r.membership(org.id, who.userId);
  if (!member || member.status !== "active") notFound();
  return {
    userId: who.userId,
    name: member.name || who.name,
    email: member.email ?? who.email,
    org,
    member,
    actor: { userId: who.userId, roles: member.roles, siteIds: member.siteIds, caseIds: member.caseIds, status: member.status },
  };
});

/** Server-side guard for pages and actions. Fails closed with a 404 so record existence never leaks. */
export async function guard(orgSlug: string, permission: PermissionKey, target?: Target) {
  const v = await viewerFor(orgSlug);
  try {
    requirePermission(v.actor, permission, target);
  } catch {
    notFound();
  }
  return v;
}
