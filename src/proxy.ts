import NextAuth from "next-auth";
import { NextResponse } from "next/server";

import { proxyAuthConfig } from "@/auth.config";
import { ANON_DRAFT_COOKIE } from "@/lib/resume/anon-cookie";

// Optimistic redirect only: it reads the session cookie and makes no
// database call (spec 0009, AC-3). It runs the light config, not src/auth.ts,
// whose jwt callback looks the user up; the auth() wrapper still rolls the
// cookie on every navigation. The authoritative check is requireUser() in
// each page, Route Handler and Server Action; this just avoids flashing
// protected UI at signed-out users. Never import src/auth.ts or anything
// that reaches the database from here (src/proxy.test.ts checks).
const { auth } = NextAuth(proxyAuthConfig);

const protectedPrefixes = ["/dashboard", "/account"];

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isProtected = protectedPrefixes.some((prefix) => pathname.startsWith(prefix));

  if (isProtected && !req.auth?.user) {
    const loginUrl = new URL("/login", req.nextUrl);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Signed-out visitors need a stable anon identity before the first
  // autosave — set it here since only a Response can write a cookie.
  if (pathname.startsWith("/builder") && !req.auth?.user && !req.cookies.get(ANON_DRAFT_COOKIE)) {
    const response = NextResponse.next();
    response.cookies.set(ANON_DRAFT_COOKIE, crypto.randomUUID(), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 180,
    });
    return response;
  }
});

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
