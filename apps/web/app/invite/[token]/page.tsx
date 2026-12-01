import { redirect } from "next/navigation";
import "../../sign-in/auth.css";
import { AuthShell } from "@/components/auth/auth-shell";
import { InviteForm } from "@/components/invite-form";
import { authMode } from "@/lib/env";
import { identity } from "@/lib/session";
import { acceptInvite } from "@/app/actions";
import { inviteInfo } from "@/app/live-actions";

export const metadata = { title: "Accept invitation" };

/** The page an invitation email links to. */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (authMode === "live") {
    const info = await inviteInfo(token);
    if (!info) {
      return (
        <AuthShell help="Already have an account? Sign in.">
          <div>
            <h1>This invitation can&apos;t be used</h1>
            <p className="sub">The link is not valid, has expired or has already been used. Ask your company admin to send you a new invitation.</p>
          </div>
          <a className="btn p xl block" href="/sign-in"><span className="bl">Go to sign in</span></a>
        </AuthShell>
      );
    }
    const who = await identity();
    if (!who && info.hasAccount) redirect(`/sign-in?redirect_url=${encodeURIComponent(`/invite/${token}`)}`);
    return <InviteForm token={token} info={info} signedInAs={who?.email ?? null} />;
  }
  return (
    <AuthShell help="Demo mode. With real sign-in switched on, this link comes by email and asks the person to create their sign-in.">
      <div>
        <h1>You have been invited</h1>
        <p className="sub">Accept to join the company in OCCUR with the role and sites you were given.</p>
      </div>
      <form action={acceptInvite.bind(null, token)}>
        <button className="btn p xl block" type="submit"><span className="bl">Accept invitation</span></button>
      </form>
    </AuthShell>
  );
}
