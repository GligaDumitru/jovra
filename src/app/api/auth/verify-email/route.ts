import { NextResponse } from "next/server";

import { verifyEmailToken } from "@/lib/auth/service";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  const redirectUrl = new URL("/login", url);

  if (!token) {
    redirectUrl.searchParams.set("error", "missing_token");
    return NextResponse.redirect(redirectUrl);
  }

  const result = await verifyEmailToken(token);
  redirectUrl.searchParams.set(
    result.success ? "verified" : "error",
    result.success ? "1" : "invalid_token",
  );

  return NextResponse.redirect(redirectUrl);
}
