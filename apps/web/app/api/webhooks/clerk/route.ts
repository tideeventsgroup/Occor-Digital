import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { rolesFromClerk } from "@occur/permissions";

/**
 * Clerk -> Supabase sync. Clerk owns sign-in and organisation membership; OCCUR keeps a
 * mirror in `organisations` and `memberships` so RLS can check them. Signature is verified
 * (Svix) before anything is written. The service role is used only here.
 */
export async function POST(req: NextRequest) {
  if (!process.env.CLERK_WEBHOOK_SIGNING_SECRET || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Webhook not configured" }, { status: 501 });
  }
  const { verifyWebhook } = await import("@clerk/nextjs/webhooks");
  let evt: Awaited<ReturnType<typeof verifyWebhook>>;
  try {
    evt = await verifyWebhook(req);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const d = evt.data as any;

  switch (evt.type) {
    case "organization.created":
    case "organization.updated": {
      const { error } = await admin.from("organisations").upsert({ clerk_org_id: d.id, slug: d.slug, name: d.name }, { onConflict: "clerk_org_id" });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      break;
    }
    case "organizationMembership.created":
    case "organizationMembership.updated": {
      const { data: org } = await admin.from("organisations").select("id").eq("clerk_org_id", d.organization.id).maybeSingle();
      if (!org) return NextResponse.json({ error: "Unknown organisation" }, { status: 404 });
      const u = d.public_user_data ?? {};
      const extra = Array.isArray(u.public_metadata?.occurRoles) ? u.public_metadata.occurRoles : [];
      const row: Record<string, unknown> = {
        organisation_id: org.id,
        user_id: u.user_id,
        display_name: [u.first_name, u.last_name].filter(Boolean).join(" ") || u.identifier,
        email: u.identifier,
        status: "active",
      };
      // Roles come from Clerk when the person first joins, or when an admin changes them in Clerk.
      // Otherwise the roles set in OCCUR (for example from an invitation) are kept.
      if (evt.type === "organizationMembership.created" || extra.length || d.role === "org:admin") row.roles = rolesFromClerk(d.role, extra);
      const { error } = await admin.from("memberships").upsert(row, { onConflict: "organisation_id,user_id" });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      if (evt.type === "organizationMembership.created" && u.identifier) {
        // Apply a pending OCCUR invitation (roles, sites, client, employee link) for this email.
        const { error: e2 } = await admin.rpc("accept_invitation", { org: org.id, p_user: u.user_id, p_email: u.identifier });
        if (e2) return NextResponse.json({ error: e2.message }, { status: 500 });
      }
      break;
    }
    case "organizationMembership.deleted": {
      const { data: org } = await admin.from("organisations").select("id").eq("clerk_org_id", d.organization.id).maybeSingle();
      if (org) await admin.from("memberships").update({ status: "deactivated" }).eq("organisation_id", org.id).eq("user_id", d.public_user_data?.user_id);
      break;
    }
  }
  return NextResponse.json({ ok: true });
}
