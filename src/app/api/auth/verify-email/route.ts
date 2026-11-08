import { NextResponse } from "next/server";

import { verifyEmailToken } from "@/lib/auth/service";
import {
  consumeRateLimitForCaller,
  peekRateLimitForCaller,
  rateLimitResponse,
} from "@/lib/rate-limit";

export async function GET(request: Request) {
  // Only a failed attempt costs budget — see src/auth.ts for why.
  const budget = await peekRateLimitForCaller("auth-attempt");
  if (!budget.allowed) {
    return rateLimitResponse(budget);
  }

  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  const redirectUrl = new URL("/login", url);

  if (!token) {
    redirectUrl.searchParams.set("error", "missing_token");
    return NextResponse.redirect(redirectUrl);
  }

  const result = await verifyEmailToken(token);
  if (!result.success) {
    await consumeRateLimitForCaller("auth-attempt");
  }
  redirectUrl.searchParams.set(
    result.success ? "verified" : "error",
    result.success ? "1" : "invalid_token",
  );

  return NextResponse.redirect(redirectUrl);
}
