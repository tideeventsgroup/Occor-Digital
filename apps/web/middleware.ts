import { NextResponse, type NextRequest } from "next/server";

/**
 * Cheap first gate: no session cookie, no entry to /o. Pages and actions still verify the session and
 * the person's membership on every request; this only saves a trip for people who are plainly signed out.
 */
export default function middleware(req: NextRequest) {
  if (process.env.DATABASE_URL && process.env.BETTER_AUTH_SECRET && req.nextUrl.pathname.startsWith("/o/")) {
    const has = req.cookies.getAll().some((c) => c.name.endsWith("better-auth.session_token"));
    if (!has) {
      const url = req.nextUrl.clone();
      url.pathname = "/sign-in";
      url.search = `?redirect_url=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`;
      return NextResponse.redirect(url);
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next|api|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)"],
};
