import { NextResponse } from "next/server";

import { auth } from "@/auth";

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
});

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
