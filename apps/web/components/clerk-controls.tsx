"use client";
import { OrganizationSwitcher, SignOutButton, UserButton } from "@clerk/nextjs";
import { Icon } from "@/lib/icon";

/** Only rendered when Clerk keys are set (the ClerkProvider is mounted in the root layout). */
export function ClerkTopbar() {
  return (
    <>
      <OrganizationSwitcher
        hidePersonal
        afterSelectOrganizationUrl="/o/:slug"
        afterCreateOrganizationUrl="/o/:slug"
        afterLeaveOrganizationUrl="/"
      />
      <UserButton />
    </>
  );
}

export function ClerkSignOut() {
  return (
    <SignOutButton redirectUrl="/sign-in">
      <button type="button" style={{ all: "unset", cursor: "pointer", marginTop: "auto", display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "10px 4px", fontSize: 12, width: "100%" }}>
        <Icon name="logout" size={22} /><span>Sign out</span>
      </button>
    </SignOutButton>
  );
}
