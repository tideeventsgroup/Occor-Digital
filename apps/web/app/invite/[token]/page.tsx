import { redirect } from "next/navigation";
import "../../sign-in/auth.css";
import { AuthShell } from "@/components/auth/auth-shell";
import { authMode } from "@/lib/env";
import { acceptInvite } from "@/app/actions";

export const metadata = { title: "Accept invitation" };

/** Demo mode: the page an invitation email would link to. With Clerk, invitations go through /sign-up. */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (authMode === "clerk") redirect("/sign-up");
  return (
    <AuthShell help="Demo mode. With Clerk switched on, this link comes by email and asks the person to create their sign-in.">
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
