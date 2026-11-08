import { NextResponse } from "next/server";

import { verifyEmailToken } from "@/lib/auth/service";
import {
  consumeRateLimitForCaller,
  rateLimitResponse,
  refundRateLimitForCaller,
} from "@/lib/rate-limit";

export async function GET(request: Request) {
  // Reserved up front and refunded on success, so only failed attempts
  // cost budget without a check-then-charge race — see src/auth.ts.
  const budget = await consumeRateLimitForCaller("auth-attempt");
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
  if (result.success) {
    await refundRateLimitForCaller("auth-attempt");
  }
  redirectUrl.searchParams.set(
    result.success ? "verified" : "error",
    result.success ? "1" : "invalid_token",
  );

  return NextResponse.redirect(redirectUrl);
}
