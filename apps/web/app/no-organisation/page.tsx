import { authMode } from "@/lib/env";

export const metadata = { title: "No organisation" };

export default async function NoOrg() {
  if (authMode === "clerk") {
    const { OrganizationList } = await import("@clerk/nextjs");
    return (
      <main className="content" style={{ display: "grid", placeItems: "center", minHeight: "100dvh" }}>
        <OrganizationList hidePersonal afterSelectOrganizationUrl="/o/:slug" afterCreateOrganizationUrl="/o/:slug" />
      </main>
    );
  }
  return (
    <main className="content" style={{ maxWidth: 560, margin: "10vh auto" }}>
      <div className="card stack">
        <h1 style={{ margin: 0 }}>You are not in an organisation yet</h1>
        <p className="muted" style={{ margin: 0 }}>Ask your company admin to invite you to OCCUR. When they do, you will see your company here.</p>
      </div>
    </main>
  );
}
