import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { ANON_DRAFT_COOKIE } from "@/lib/resume/anon-cookie";

// Optimistic redirect only — cookie-based session check, no DB round trip.
// The authoritative check is requireUser() in each Route Handler/Server Action;
// this just avoids flashing protected UI at signed-out users.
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
