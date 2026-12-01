import { Suspense } from "react";
import { notFound } from "next/navigation";
import "../sign-in/auth.css";
import { ResetPassword } from "@/components/reset-password";
import { authMode } from "@/lib/env";

export const dynamic = "force-dynamic"; // the page depends on who is signed in
export const metadata = { title: "Choose a new password" };

export default function ResetPage() {
  if (authMode !== "live") notFound();
  return <Suspense fallback={null}><ResetPassword /></Suspense>;
}
