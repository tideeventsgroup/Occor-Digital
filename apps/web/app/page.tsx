import { redirect } from "next/navigation";
import { identity, repo } from "@/lib/session";

export default async function Home() {
  const who = await identity();
  if (!who) redirect("/sign-in");
  const orgs = await (await repo()).orgsForUser(who.userId);
  if (orgs[0]) redirect(`/o/${orgs[0].slug}`);
  redirect("/no-organisation");
}
