import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Next.js 16 proxy (formerly middleware). UX guard ONLY: redirects
 * unauthenticated users away from /dashboard and authenticated users
 * away from the landing page. Real authorization always happens in
 * route handlers via getTenantContext() — cookie presence here is not
 * proof of a valid session.
 */
const SESSION_COOKIES = [
  "better-auth.session_token",
  "__Secure-better-auth.session_token",
  "access_token", // legacy (pre-Better-Auth) — harmless if absent
];

function hasSession(request: NextRequest): boolean {
  return SESSION_COOKIES.some((name) => request.cookies.has(name));
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const authed = hasSession(request);

  if (pathname.startsWith("/dashboard") && !authed) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  if (pathname === "/" && authed) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/"],
};
