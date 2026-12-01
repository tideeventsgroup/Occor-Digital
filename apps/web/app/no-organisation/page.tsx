import "../sign-in/auth.css";
import { AuthShell } from "@/components/auth/auth-shell";
import { NoOrganisation } from "@/components/no-organisation";
import { redirect } from "next/navigation";
import { authMode } from "@/lib/env";
import { identity, repo } from "@/lib/session";

export const dynamic = "force-dynamic"; // the page depends on who is signed in
export const metadata = { title: "Choose your company" };

export default async function NoOrg() {
  if (authMode === "live") {
    const who = await identity();
    if (!who) redirect("/sign-in");
    return <NoOrganisation orgs={await (await repo()).orgsForUser(who.userId)} />;
  }
  return (
    <AuthShell help="Demo mode">
      <div>
        <h1>You are not in a company yet</h1>
        <p className="sub">Ask your company admin to invite you to OCCUR. When they do, you will see your company here.</p>
      </div>
      <a className="btn sec xl block" href="/sign-in">Back to sign in</a>
    </AuthShell>
  );
}
