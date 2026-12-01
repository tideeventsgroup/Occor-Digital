"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { acceptDemoInvitation, DEMO_PEOPLE, resetDemo } from "@/lib/data/demo";
import { authMode } from "@/lib/env";
import { DEMO_COOKIE } from "@/lib/session";

export async function demoSignIn(form: FormData) {
  if (authMode !== "demo") redirect("/sign-in");
  const p = DEMO_PEOPLE.find((x) => x.userId === form.get("user"));
  if (!p) redirect("/sign-in");
  (await cookies()).set(DEMO_COOKIE, p.userId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 8 });
  redirect(`/o/${p.org}`);
}

export async function signOut() {
  (await cookies()).delete(DEMO_COOKIE);
  redirect("/sign-in");
}

export async function demoReset() {
  if (authMode !== "demo") return;
  resetDemo();
  redirect("/");
}

/** Demo mode: accept an invitation link and sign in as the new person. */
export async function acceptInvite(token: string) {
  if (authMode !== "demo") redirect("/sign-up");
  const res = acceptDemoInvitation(token);
  if (!res) redirect("/sign-in?invite=used");
  (await cookies()).set(DEMO_COOKIE, res.userId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 8 });
  redirect(`/o/${res.orgSlug}`);
}
