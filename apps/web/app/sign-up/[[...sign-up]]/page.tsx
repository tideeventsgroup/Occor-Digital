import { Suspense } from "react";
import { redirect } from "next/navigation";
import "../../sign-in/auth.css";
import { CustomSignUp } from "@/components/custom-sign-up";
import { authMode } from "@/lib/env";

export const dynamic = "force-dynamic"; // the page depends on who is signed in
export const metadata = { title: "Create account" };

export default async function SignUpPage() {
  if (authMode !== "live") redirect("/sign-in"); // demo mode has no accounts to create
  return (
    <Suspense fallback={null}>
      <CustomSignUp />
    </Suspense>
  );
}
