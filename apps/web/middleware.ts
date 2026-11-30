import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const clerkOn = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);
const isProtected = createRouteMatcher(["/o(.*)"]);

// The URL decides the active organisation: /o/<slug> makes <slug> active in the Clerk session,
// so auth().orgId always matches the organisation the page is showing.
const withClerk = clerkMiddleware(
  async (auth, req) => {
    if (isProtected(req)) await auth.protect();
  },
  { organizationSyncOptions: { organizationPatterns: ["/o/:slug", "/o/:slug/(.*)"] } },
);

export default function middleware(req: NextRequest, ev: NextFetchEvent) {
  if (clerkOn) return withClerk(req, ev);
  // Demo mode: pages check the demo cookie themselves.
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)", "/(api|trpc)(.*)"],
};
