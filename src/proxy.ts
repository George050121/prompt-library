import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

// Next.js 16 "proxy" (formerly middleware). Sends visitors without a session cookie
// to /sign-in, remembering where they were going.
//
// This is only a fast, optimistic check: it looks for the cookie but doesn't
// validate it. The real check is requireUser() in `@/lib/session`, which pages,
// server actions and route handlers must call.
export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) {
    return NextResponse.next();
  }

  const signInUrl = new URL("/sign-in", request.url);
  const destination = request.nextUrl.pathname + request.nextUrl.search;
  if (destination !== "/") {
    signInUrl.searchParams.set("callbackURL", destination);
  }
  return NextResponse.redirect(signInUrl);
}

export const config = {
  // Every route except the sign-in page, API routes (they check auth themselves
  // and answer with 401 rather than a redirect), Next.js internals and static files.
  matcher: [
    "/((?!sign-in|api/|_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
