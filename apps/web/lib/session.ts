import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { requirePermission, type PermissionKey, type Target } from "@occur/permissions";
import { authMode, dataMode } from "./env";
import { demoRepo } from "./data/demo";
import { pgRepo } from "./data/pg";
import type { Repository, Viewer } from "./data/types";

export const DEMO_COOKIE = "occur-demo-user";

interface Identity { userId: string; name: string; email?: string | null }

/** Who is signed in (Better Auth, or the demo persona cookie). */
export const identity = cache(async (): Promise<Identity | null> => {
  if (authMode === "live") {
    const { auth } = await import("./auth");
    const session = await auth().api.getSession({ headers: await headers() });
    if (!session) return null;
    return { userId: session.user.id, name: session.user.name || "Signed in", email: session.user.email };
  }
  const id = (await cookies()).get(DEMO_COOKIE)?.value;
  if (!id) return null;
  return { userId: id, name: id };
});

export const repo = cache(async (): Promise<Repository> => {
  const who = await identity();
  return dataMode === "postgres" && who ? pgRepo(who.userId) : demoRepo(who?.userId ?? null);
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
